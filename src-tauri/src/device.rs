//! Single-owner device worker.
//!
//! The HID handle is `Send` but not `Sync`, so one thread owns the
//! [`Connection`]. Commands send requests over a channel and wait for the
//! reply; packets nobody waits for are forwarded as events (to the frontend
//! in the app, to a collector in tests).

use std::collections::VecDeque;
use std::sync::Mutex;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender, SyncSender};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use ame_protocol::backup::{Backup, BackupProgress};
use ame_protocol::packet::Packet;
use ame_protocol::transport::Connection;

/// How often the worker checks for queued requests while reading.
const POLL_INTERVAL: Duration = Duration::from_millis(20);
/// Extra time the caller waits on top of the request timeout.
const REPLY_GRACE: Duration = Duration::from_secs(1);

enum DeviceRequest {
    Send {
        function: u8,
        data: Vec<u8>,
        expected: Option<u8>,
        timeout: Duration,
        reply: SyncSender<Result<Option<Packet>, String>>,
    },
    /// A multi-step operation that needs exclusive use of the connection
    /// (IR/ADT transfers and other long sequences).
    Job {
        job: DeviceJob,
        reply: SyncSender<Result<(), String>>,
    },
    Shutdown,
}

/// Multi-step device operations executed by the worker thread.
pub enum DeviceJob {
    WriteIr {
        position: u8,
        name: String,
        data: Vec<u8>,
    },
    WriteAdt {
        position: u8,
        name: String,
        data: Vec<u8>,
    },
    /// Reads a full backup and writes it as JSON to `path`.
    ExportBackup { path: String },
    /// Restores a previously exported full backup.
    RestoreBackup { backup: Box<Backup> },
}

struct Pending {
    code: u8,
    /// Payload of the original request; identical requests are coalesced.
    data: Vec<u8>,
    /// Every caller waiting for this one device response.
    replies: Vec<SyncSender<Result<Option<Packet>, String>>>,
    deadline: Instant,
}

/// A request that has not been written to the device yet. Requests are sent
/// one at a time: the device drops or misroutes commands when several are
/// outstanding (the vendor app also waits for each answer).
struct Queued {
    function: u8,
    data: Vec<u8>,
    expected: Option<u8>,
    timeout: Duration,
    replies: Vec<SyncSender<Result<Option<Packet>, String>>>,
}

/// Managed Tauri state holding the current device worker, if connected.
#[derive(Default)]
pub struct DeviceState {
    worker: Mutex<Option<DeviceWorker>>,
}

impl DeviceState {
    /// Starts the worker for an open connection.
    pub fn connect(
        &self,
        conn: Connection,
        on_event: impl Fn(Packet) + Send + 'static,
        on_progress: impl Fn(BackupProgress) + Send + 'static,
    ) -> Result<(), String> {
        let mut guard = self.worker.lock().map_err(|_| "device state is poisoned")?;
        if guard.is_some() {
            return Err("device already connected".into());
        }
        *guard = Some(DeviceWorker::spawn(conn, on_event, on_progress));
        Ok(())
    }

    /// Stops the worker and closes the device.
    pub fn disconnect(&self) {
        if let Ok(mut guard) = self.worker.lock() {
            guard.take();
        }
    }

    pub fn is_connected(&self) -> bool {
        self.worker
            .lock()
            .map(|guard| guard.is_some())
            .unwrap_or(false)
    }

    /// Sends a packet and, when `expected` is set, waits for that response.
    pub fn send(
        &self,
        function: u8,
        data: Vec<u8>,
        expected: Option<u8>,
        timeout: Duration,
    ) -> Result<Option<Packet>, String> {
        let guard = self.worker.lock().map_err(|_| "device state is poisoned")?;
        let worker = guard.as_ref().ok_or("device not connected")?;
        worker.send(function, data, expected, timeout)
    }

    /// Runs a multi-step job on the worker thread.
    pub fn run_job(&self, job: DeviceJob) -> Result<(), String> {
        let guard = self.worker.lock().map_err(|_| "device state is poisoned")?;
        let worker = guard.as_ref().ok_or("device not connected")?;
        worker.run_job(job)
    }
}

struct DeviceWorker {
    tx: Sender<DeviceRequest>,
    join: Option<JoinHandle<()>>,
}

impl DeviceWorker {
    fn spawn(
        conn: Connection,
        on_event: impl Fn(Packet) + Send + 'static,
        on_progress: impl Fn(BackupProgress) + Send + 'static,
    ) -> Self {
        let (tx, rx) = mpsc::channel();
        let join = thread::spawn(move || run(conn, rx, on_event, on_progress));
        Self {
            tx,
            join: Some(join),
        }
    }

    fn send(
        &self,
        function: u8,
        data: Vec<u8>,
        expected: Option<u8>,
        timeout: Duration,
    ) -> Result<Option<Packet>, String> {
        let (reply, reply_rx) = mpsc::sync_channel(1);
        self.tx
            .send(DeviceRequest::Send {
                function,
                data,
                expected,
                timeout,
                reply,
            })
            .map_err(|_| "device worker stopped".to_string())?;
        reply_rx.recv_timeout(timeout + REPLY_GRACE).map_err(|_| {
            format!(
                "timed out waiting for device response 0x{:02x}",
                expected.unwrap_or(function)
            )
        })?
    }

    fn run_job(&self, job: DeviceJob) -> Result<(), String> {
        let (reply, reply_rx) = mpsc::sync_channel(1);
        self.tx
            .send(DeviceRequest::Job { job, reply })
            .map_err(|_| "device worker stopped".to_string())?;
        reply_rx
            .recv_timeout(Duration::from_secs(900))
            .map_err(|_| "timed out waiting for the device job".to_string())?
    }
}

impl Drop for DeviceWorker {
    fn drop(&mut self) {
        let _ = self.tx.send(DeviceRequest::Shutdown);
        if let Some(join) = self.join.take() {
            let _ = join.join();
        }
    }
}

fn run(
    mut conn: Connection,
    requests: Receiver<DeviceRequest>,
    on_event: impl Fn(Packet),
    on_progress: impl Fn(BackupProgress),
) {
    let mut pending: VecDeque<Pending> = VecDeque::new();
    let mut queued: VecDeque<Queued> = VecDeque::new();
    let mut deferred_job: Option<(DeviceJob, SyncSender<Result<(), String>>)> = None;

    loop {
        match requests.recv_timeout(POLL_INTERVAL) {
            Ok(DeviceRequest::Send {
                function,
                data,
                expected,
                timeout,
                reply,
            }) => {
                // Coalesce an identical request that is already waiting:
                // send the command once and fan the response out to every
                // caller. The device does not reliably answer duplicates
                // (the vendor app also resolves all waiters from one event).
                if let Some(queued) = pending
                    .iter_mut()
                    .find(|p| Some(p.code) == expected && p.data == data)
                    .map(|p| &mut p.replies)
                    .or_else(|| {
                        queued
                            .iter_mut()
                            .find(|q| q.expected == expected && q.data == data)
                            .map(|q| &mut q.replies)
                    })
                {
                    queued.push(reply);
                } else {
                    queued.push_back(Queued {
                        function,
                        data,
                        expected,
                        timeout,
                        replies: vec![reply],
                    });
                }
            }
            Ok(DeviceRequest::Job { job, reply }) => deferred_job = Some((job, reply)),
            Ok(DeviceRequest::Shutdown) | Err(RecvTimeoutError::Disconnected) => return,
            Err(RecvTimeoutError::Timeout) => {}
        }

        // A job needs the link to itself: run it only when nothing else waits.
        if pending.is_empty()
            && queued.is_empty()
            && let Some((job, reply)) = deferred_job.take()
        {
            let result = match job {
                DeviceJob::WriteIr {
                    position,
                    name,
                    data,
                } => conn
                    .write_ir_slot(position, &name, &data)
                    .map_err(|err| err.to_string()),
                DeviceJob::WriteAdt {
                    position,
                    name,
                    data,
                } => conn
                    .write_adt_slot(position, &name, &data)
                    .map_err(|err| err.to_string()),
                DeviceJob::ExportBackup { path } => conn
                    .export_backup(&on_progress)
                    .map_err(|err| err.to_string())
                    .and_then(|backup| {
                        let json = backup.to_json().map_err(|err| err.to_string())?;
                        std::fs::write(&path, json).map_err(|err| err.to_string())
                    }),
                DeviceJob::RestoreBackup { backup } => conn
                    .restore_backup(&backup, &on_progress)
                    .map_err(|err| err.to_string()),
            };
            let _ = reply.send(result);
        }

        // Dispatch the next request when the link is free.
        if pending.is_empty()
            && let Some(next) = queued.pop_front()
        {
            match next.expected {
                Some(code) => match conn.send_function(next.function, next.data.clone()) {
                    Ok(()) => pending.push_back(Pending {
                        code,
                        data: next.data,
                        replies: next.replies,
                        deadline: Instant::now() + next.timeout,
                    }),
                    Err(err) => {
                        for reply in next.replies {
                            let _ = reply.send(Err(err.to_string()));
                        }
                    }
                },
                None => {
                    let result = conn
                        .send_function(next.function, next.data)
                        .map(|()| None)
                        .map_err(|err| err.to_string());
                    for reply in next.replies {
                        let _ = reply.send(result.clone());
                    }
                }
            }
        }

        expire(&mut pending);
        match conn.read_packet(POLL_INTERVAL) {
            Ok(Some(packet)) => match pending.iter().position(|p| p.code == packet.function) {
                Some(pos) => {
                    let pending = pending.remove(pos).expect("position just found");
                    for reply in pending.replies {
                        let _ = reply.send(Ok(Some(packet.clone())));
                    }
                }
                None => on_event(packet),
            },
            Ok(None) => {}
            Err(err) => {
                for pending in pending.drain(..) {
                    for reply in pending.replies {
                        let _ = reply.send(Err(err.to_string()));
                    }
                }
                for queued in queued.drain(..) {
                    for reply in queued.replies {
                        let _ = reply.send(Err(err.to_string()));
                    }
                }
                return;
            }
        }
        expire(&mut pending);
    }
}

fn expire(pending: &mut VecDeque<Pending>) {
    let now = Instant::now();
    let mut index = 0;
    while index < pending.len() {
        if pending[index].deadline <= now {
            let pending = pending.remove(index).expect("index in range");
            let message = format!(
                "timed out waiting for device response 0x{:02x}",
                pending.code
            );
            for reply in pending.replies {
                let _ = reply.send(Err(message.clone()));
            }
        } else {
            index += 1;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ame_protocol::commands::{CMD_GET_DEVICE_VERSION_INFO, EVT_VERSION_INFO};
    use std::sync::{Arc, Mutex};

    #[test]
    fn expire_notifies_every_coalesced_caller() {
        let (first_tx, first_rx) = mpsc::sync_channel(1);
        let (second_tx, second_rx) = mpsc::sync_channel(1);
        let mut pending = VecDeque::from([Pending {
            code: 0x80,
            data: Vec::new(),
            replies: vec![first_tx, second_tx],
            deadline: Instant::now() - Duration::from_millis(1),
        }]);

        expire(&mut pending);

        assert!(pending.is_empty());
        assert!(first_rx.try_recv().is_ok());
        assert!(second_rx.try_recv().is_ok());
    }

    #[test]
    #[ignore = "requires a connected AME 200 Pro"]
    fn worker_reads_firmware_version_from_hardware() {
        let conn = Connection::open().expect("open device");
        let events = Arc::new(Mutex::new(Vec::new()));
        let collected = Arc::clone(&events);
        let worker = DeviceWorker::spawn(
            conn,
            move |packet| collected.lock().unwrap().push(packet),
            |_| {},
        );

        let response = worker
            .send(
                CMD_GET_DEVICE_VERSION_INFO,
                vec![],
                Some(EVT_VERSION_INFO),
                Duration::from_secs(3),
            )
            .expect("request")
            .expect("response");

        assert_eq!(response.function, EVT_VERSION_INFO);
        assert!(response.data.starts_with(b"V"), "got {:?}", response.data);
    }
}
