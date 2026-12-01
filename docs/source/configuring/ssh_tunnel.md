(ssh-tunnel-guide)=

# Running Notebook over an SSH Tunnel

When you run Jupyter Notebook on a remote machine (a lab server, a cloud VM,
or an HPC login node), you usually still want to use the interface from your
local laptop's browser. An **SSH tunnel** (also called SSH port forwarding)
lets you do this securely without exposing the server to the public internet.

This guide covers the SSH-tunnel-only path. If instead you need many users to
share one deployment, prefer [JupyterHub](https://jupyterhub.readthedocs.io);
if you intentionally want a publicly reachable notebook, read the
[Jupyter Server security guide](https://jupyter-server.readthedocs.io/en/stable/operators/security.html)
first.

## When to use an SSH tunnel

Use an SSH tunnel when:

- you are the only (or primary) user of the remote notebook server,
- you already have SSH access to the remote machine, and
- you do not want to open any firewall ports on the remote host.

## How port forwarding works

`ssh -L 8888:localhost:8888 user@remote` opens a connection from your laptop
and forwards any traffic sent to **your** `localhost:8888` through the
encrypted SSH connection to `localhost:8888` **on the remote machine**. The
notebook server only ever binds to the remote loopback interface, so it is
never reachable from outside the remote host.

## Step 1 — Configure the server on the remote machine

Start Jupyter Notebook on the remote host, binding to the loopback interface
only, disabling browser auto-open, fixing a known port, and securing it with a
password (or the default token):

```bash
jupyter notebook \
  --ServerApp.ip=127.0.0.1 \
  --ServerApp.open_browser=False \
  --ServerApp.port=8888 \
  --ServerApp.password='sha1:...'   # or omit to use the default token
```

Binding to `127.0.0.1` is important: it keeps the server private so that the
only way in is through the SSH tunnel.

## Step 2 — Open the tunnel from your laptop

In a terminal **on your local machine**, run:

```bash
ssh -L 8888:localhost:8888 your_username@your_server_ip
```

Leave this terminal open for as long as you are using the notebook. The first
number (`8888` here) is the **local** port; the number after `localhost:`
(`8888`) is the port the notebook is listening on **on the remote**.

## Step 3 — Open the notebook in your browser

On your laptop, navigate to:

```
http://localhost:8888/
```

If you used the default token, append it to the URL printed by the server, or
paste it into the password box when prompted.

## Tips and pitfalls

- **Flaky connections:** add `-o ServerAliveInterval=30` to keep the tunnel
  alive, or wrap the command with `autossh` to reconnect automatically.
- **Multiple remote machines:** give each a distinct local port
  (e.g. `-L 8889:localhost:8888` for a second host) to avoid collisions.
- **Jump / bastion hosts:** add `-J bastion_user@bastion_host` to hop through
  an intermediate machine.
- **JupyterLab:** the exact same workflow works for `jupyter lab` — just start
  `jupyter lab` on the remote instead of `jupyter notebook`.

## Troubleshooting

- **`channel 2: open failed: connect failed: Connection refused`** — the
  notebook server is not running, or it is not listening on the port you
  forwarded. Re-check Step 1.
- **`bind: Address already in use`** — something on your laptop already uses
  that local port. Pick a different local port in the `-L` flag.
- **The browser page hangs or shows "invalid HTTP response"** — the local and
  remote port numbers in your `-L` flag are usually swapped or wrong; the port
  after `localhost:` must match the notebook's `--ServerApp.port`.
