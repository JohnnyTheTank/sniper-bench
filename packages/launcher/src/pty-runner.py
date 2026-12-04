#!/usr/bin/env python3
"""Minimal PTY wrapper so CLI harnesses like `agy -p` that expect a TTY do not hang."""
import os
import pty
import select
import sys

def main() -> int:
    if len(sys.argv) < 2:
        sys.stderr.write("Usage: pty-runner.py <command> [args...]\n")
        return 2

    cmd = sys.argv[1:]
    pid, master_fd = pty.fork()
    if pid == 0:
        os.execvp(cmd[0], cmd)
        return 127

    chunks = []
    while True:
        try:
            r, _, _ = select.select([master_fd], [], [], 0.2)
            if master_fd in r:
                data = os.read(master_fd, 4096)
                if not data:
                    break
                sys.stdout.buffer.write(data)
                sys.stdout.buffer.flush()
                chunks.append(data)
        except OSError:
            break
        finished_pid, status = os.waitpid(pid, os.WNOHANG)
        if finished_pid == pid:
            # Drain remaining output
            while True:
                try:
                    data = os.read(master_fd, 4096)
                    if not data:
                        break
                    sys.stdout.buffer.write(data)
                    sys.stdout.buffer.flush()
                except OSError:
                    break
            os.close(master_fd)
            return os.waitstatus_to_exitcode(status)

    _, status = os.waitpid(pid, 0)
    os.close(master_fd)
    return os.waitstatus_to_exitcode(status)

if __name__ == "__main__":
    sys.exit(main())
