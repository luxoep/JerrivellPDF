// SPDX-License-Identifier: MIT OR Apache-2.0
use super::types::Request;
use serde::Deserialize;
use serde_json::Value;
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    path::PathBuf,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{mpsc, Arc, Mutex},
};

const MAX_REPLY: u64 = 48 * 1024 * 1024;
const WORKER_CLOSED: &str = "SOLIDWORKS 核对进程已结束，请重新开始核对。";
type Response = Result<Value, String>;

struct Pending {
    export: bool,
    sender: mpsc::SyncSender<Response>,
}

#[derive(Default)]
struct Channel {
    pending: Mutex<PendingReplies>,
    progress: Mutex<Option<Value>>,
    latest_export: Mutex<Option<String>>,
}

#[derive(Default)]
struct PendingReplies {
    closed: bool,
    requests: HashMap<u64, Pending>,
}

impl Channel {
    fn finish_pending(&self, error: &str) {
        let mut pending = self.pending.lock().unwrap();
        pending.closed = true;
        for pending in pending.requests.drain().map(|(_, value)| value) {
            let _ = pending.sender.send(Err(error.to_owned()));
        }
        drop(pending);
        self.progress.lock().unwrap().take();
        self.latest_export.lock().unwrap().take();
    }
}

#[derive(Deserialize)]
struct Reply {
    id: Option<u64>,
    result: Option<Value>,
    error: Option<String>,
    progress: Option<Value>,
}

fn receive(reader: impl Read, channel: Arc<Channel>) {
    let mut reader = BufReader::new(reader);
    loop {
        let mut line = String::new();
        if !matches!((&mut reader).take(MAX_REPLY + 1).read_line(&mut line),
            Ok(size) if size > 0 && size as u64 <= MAX_REPLY && line.ends_with('\n'))
        {
            break;
        }
        let Ok(reply) = serde_json::from_str::<Reply>(&line) else {
            break;
        };
        if let Some(progress) = reply.progress {
            *channel.progress.lock().unwrap() = Some(progress);
        }
        if let Some(id) = reply.id {
            let pending = channel.pending.lock().unwrap().requests.remove(&id);
            if let Some(pending) = pending {
                let result = reply
                    .error
                    .map_or_else(|| Ok(reply.result.unwrap_or(Value::Null)), Err);
                if pending.export {
                    if let Some(path) = result
                        .as_ref()
                        .ok()
                        .and_then(|value| value.get("path"))
                        .and_then(Value::as_str)
                    {
                        *channel.latest_export.lock().unwrap() = Some(path.to_owned());
                    }
                }
                let _ = pending.sender.send(result);
            }
        }
    }
    channel.finish_pending(WORKER_CLOSED);
}

struct Worker {
    child: Child,
    input: Option<ChildStdin>,
    channel: Arc<Channel>,
}

pub(super) struct Client {
    executable: PathBuf,
    worker: Option<Worker>,
    next: u64,
}

impl Client {
    pub fn new(executable: PathBuf) -> Self {
        Self {
            executable,
            worker: None,
            next: 0,
        }
    }

    pub fn reset(&mut self) {
        if let Some(worker) = self.worker.as_mut() {
            // EOF lets the STA cancel safely and close only drawings it owns.
            // Do not start another worker until it has released the CAD session.
            worker.input.take();
            worker.channel.finish_pending("CAD_CANCELLED");
        }
    }

    pub fn progress(&self) -> Option<Value> {
        self.worker
            .as_ref()
            .filter(|worker| worker.input.is_some())
            .and_then(|worker| worker.channel.progress.lock().unwrap().clone())
    }

    pub fn owns_export(&self, path: &str) -> bool {
        self.worker
            .as_ref()
            .filter(|worker| worker.input.is_some())
            .is_some_and(|worker| {
                worker.channel.latest_export.lock().unwrap().as_deref() == Some(path)
            })
    }

    fn start(&mut self) -> Result<(), String> {
        if let Some(worker) = self.worker.as_mut() {
            if worker
                .child
                .try_wait()
                .map_err(|_| WORKER_CLOSED)?
                .is_none()
            {
                return if worker.input.is_some() {
                    Ok(())
                } else {
                    Err("上一次 SOLIDWORKS 任务正在结束，请稍后重试。".into())
                };
            }
            self.worker.take();
        }
        let executable = self
            .executable
            .canonicalize()
            .map_err(|_| "SOLIDWORKS 校审组件未安装，请使用完整的 Jerrivell PDF 安装包。")?;
        let mut command = Command::new(executable);
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08004000);
        }
        let mut child = command
            .spawn()
            .map_err(|_| "无法启动 SOLIDWORKS 校审组件。")?;
        let output = child.stdout.take().ok_or(WORKER_CLOSED)?;
        let input = child.stdin.take();
        let channel = Arc::new(Channel::default());
        let receive_channel = channel.clone();
        std::thread::spawn(move || receive(output, receive_channel));
        self.worker = Some(Worker {
            child,
            input,
            channel,
        });
        Ok(())
    }

    pub fn send(
        &mut self,
        command: String,
        args: Value,
    ) -> Result<mpsc::Receiver<Response>, String> {
        if self.worker.is_none() && (command == "cancel" || command == "clear") {
            let (sender, response) = mpsc::sync_channel(1);
            let _ = sender.send(Ok(serde_json::json!({"accepted": false})));
            return Ok(response);
        }
        self.start()?;
        let worker = self.worker.as_mut().ok_or(WORKER_CLOSED)?;
        self.next += 1;
        let id = self.next;
        let export = command == "export";
        let starts_review = matches!(command.as_str(), "validate" | "pdm_history" | "pdm_compare");
        if starts_review || command == "clear" {
            worker.channel.latest_export.lock().unwrap().take();
        }
        if starts_review || export {
            worker.channel.progress.lock().unwrap().take();
        }
        let mut bytes =
            serde_json::to_vec(&Request { id, command, args }).map_err(|_| "无法编码校审请求。")?;
        if bytes.len() > 128 * 1024 {
            return Err("SOLIDWORKS 请求超过大小限制。".into());
        }
        bytes.push(b'\n');
        let (sender, response) = mpsc::sync_channel(1);
        {
            let mut pending = worker.channel.pending.lock().unwrap();
            if pending.closed {
                drop(pending);
                self.reset();
                return Err(WORKER_CLOSED.into());
            }
            pending.requests.insert(id, Pending { export, sender });
        }
        let input = worker.input.as_mut().ok_or(WORKER_CLOSED)?;
        if input
            .write_all(&bytes)
            .and_then(|()| input.flush())
            .is_err()
        {
            self.reset();
            return Err(WORKER_CLOSED.into());
        }
        Ok(response)
    }
}
