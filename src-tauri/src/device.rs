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
    Shutdown,
}

struct Pending {
    code: u8,
    reply: SyncSender<Result<Option<Packet>, String>>,
    deadline: Instant,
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
    ) -> Result<(), String> {
        let mut guard = self.worker.lock().map_err(|_| "device state is poisoned")?;
        if guard.is_some() {
            return Err("device already connected".into());
        }
        *guard = Some(DeviceWorker::spawn(conn, on_event));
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
}

struct DeviceWorker {
    tx: Sender<DeviceRequest>,
    join: Option<JoinHandle<()>>,
}

impl DeviceWorker {
    fn spawn(conn: Connection, on_event: impl Fn(Packet) + Send + 'static) -> Self {
        let (tx, rx) = mpsc::channel();
        let join = thread::spawn(move || run(conn, rx, on_event));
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
}

impl Drop for DeviceWorker {
    fn drop(&mut self) {
        let _ = self.tx.send(DeviceRequest::Shutdown);
        if let Some(join) = self.join.take() {
            let _ = join.join();
        }
    }
}

fn run(mut conn: Connection, requests: Receiver<DeviceRequest>, on_event: impl Fn(Packet)) {
    let mut pending: VecDeque<Pending> = VecDeque::new();
    loop {
        match requests.recv_timeout(POLL_INTERVAL) {
            Ok(DeviceRequest::Send {
                function,
                data,
                expected,
                timeout,
                reply,
            }) => {
                if let Err(err) = conn.send_function(function, data) {
                    let _ = reply.send(Err(err.to_string()));
                    continue;
                }
                match expected {
                    Some(code) => pending.push_back(Pending {
                        code,
                        reply,
                        deadline: Instant::now() + timeout,
                    }),
                    None => {
                        let _ = reply.send(Ok(None));
                    }
                }
            }
            Ok(DeviceRequest::Shutdown) | Err(RecvTimeoutError::Disconnected) => return,
            Err(RecvTimeoutError::Timeout) => {}
        }

        expire(&mut pending);
        match conn.read_packet(POLL_INTERVAL) {
            Ok(Some(packet)) => match pending.iter().position(|p| p.code == packet.function) {
                Some(pos) => {
                    let pending = pending.remove(pos).expect("position just found");
                    let _ = pending.reply.send(Ok(Some(packet)));
                }
                None => on_event(packet),
            },
            Ok(None) => {}
            Err(err) => {
                for pending in pending.drain(..) {
                    let _ = pending.reply.send(Err(err.to_string()));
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
            let _ = pending.reply.send(Err(format!(
                "timed out waiting for device response 0x{:02x}",
                pending.code
            )));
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
    #[ignore = "requires a connected AME 200 Pro"]
    fn worker_reads_firmware_version_from_hardware() {
        let conn = Connection::open().expect("open device");
        let events = Arc::new(Mutex::new(Vec::new()));
        let collected = Arc::clone(&events);
        let worker =
            DeviceWorker::spawn(conn, move |packet| collected.lock().unwrap().push(packet));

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
