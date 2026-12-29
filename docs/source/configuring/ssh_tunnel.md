(running-ssh-tunnel)=

# Running Jupyter Notebook over an SSH Tunnel

When Jupyter Notebook runs on a remote server, an SSH local port-forwarding
tunnel lets you open the notebook interface in your local browser over an
encrypted connection without exposing the notebook server directly to the
network.

## 1. Start Jupyter Notebook on the remote server

Connect to the remote host and start the notebook server bound to the local
loopback interface without opening a browser on the server:

```bash
jupyter notebook --no-browser --ip=127.0.0.1 --port=8888
```

The server prints a URL containing an authentication token, for example:

```text
http://127.0.0.1:8888/tree?token=<token>
```

Keep this process running (for example, inside a terminal multiplexer such as
`tmux` or `screen`) so the server remains active after you disconnect. You can
list running servers and their tokens later with:

```bash
jupyter server list
```

```{note}
When using an SSH tunnel, you do **not** need to expose the server on all
interfaces (`c.ServerApp.ip = '0.0.0.0'` or `''`) or enable
`c.ServerApp.allow_remote_access = True`. The SSH daemon connects to the
server locally on the remote host.
```

## 2. Create the SSH tunnel from your local machine

Open a new terminal on your local machine and forward a local port to the
remote server's loopback address and port:

```bash
ssh -N -L 8888:127.0.0.1:8888 <user>@<remote-host>
```

- `-N` tells SSH not to run a remote command, keeping the connection open for
  port forwarding only.
- `-L <local_port>:127.0.0.1:<remote_port>` forwards connections made to
  `127.0.0.1:<local_port>` on your local machine to `127.0.0.1:<remote_port>`
  on the remote host.

If your local port `8888` is already in use, choose another local port (for
example, `8889`) while keeping the remote port the same:

```bash
ssh -N -L 8889:127.0.0.1:8888 <user>@<remote-host>
```

If you connect through a bastion (jump) host, add `-J <jump-host>`:

```bash
ssh -N -J <jump-host> -L 8888:127.0.0.1:8888 <user>@<remote-host>
```

Leave this terminal open while using the notebook. Press `Ctrl+C` to close the
tunnel when you are done.

## 3. Open the notebook in your local browser

Paste the URL printed in step 1 into your local browser. If you forwarded to a
different local port (such as `8889`), replace the port in the URL with your
local port:

```text
http://127.0.0.1:8889/tree?token=<token>
```

## Troubleshooting

- **"Invalid HTTP response" in the browser:** Check that the forwarded remote
  port matches the port Jupyter Notebook is actually listening on, and that the
  URL scheme matches the server configuration (`http://` by default, or
  `https://` only if you configured TLS certificates on the server).
- **Connection refused or `localhost` mismatch:** On systems where `localhost`
  resolves to IPv6 (`::1`) while the server binds to IPv4 (`127.0.0.1`), use
  `127.0.0.1` explicitly in both `--ip=127.0.0.1` and the `-L` argument.
- **Local port already in use:** Change only the first port in
  `-L <local_port>:127.0.0.1:<remote_port>` and use that same `<local_port>`
  in your browser URL.
- **Forwarding rejected by the SSH server:** Verify that TCP forwarding is
  permitted on the remote SSH daemon (`AllowTcpForwarding yes` in
  `sshd_config`) or contact your system administrator.
- **Token or password authentication:** Do not disable authentication for
  convenience. Use the generated token or set a password with
  `jupyter server password`. See the
  [Jupyter Server security documentation](https://jupyter-server.readthedocs.io/en/stable/operators/security.html)
  for additional guidance.
