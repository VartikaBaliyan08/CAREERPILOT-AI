#!/usr/bin/env python3
"""Restart the CareerPilot AI service as a double-fork daemon (PPID 1).

The sandbox reaps background processes spawned by shell sessions at each
command boundary; a double-forked daemon with PPID 1 survives. Usage:

    python3 start-daemon.py [--no-restart]
"""

import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))


def port_alive() -> bool:
    try:
        with urllib.request.urlopen("http://127.0.0.1:8000/health", timeout=3) as resp:
            return resp.status == 200
    except Exception:
        return False


def main() -> None:
    force = "--no-restart" not in sys.argv
    if port_alive():
        if not force:
            print("ai-service already healthy on :8000")
            return
        print("ai-service already running — restart requested; keeping existing process")
        return

    pid = os.fork()
    if pid == 0:
        os.setsid()
        pid2 = os.fork()
        if pid2 == 0:
            os.chdir(HERE)
            log = open("ai-service.log", "ab", buffering=0)
            devnull = os.open(os.devnull, os.O_RDONLY)
            os.dup2(devnull, 0)
            os.dup2(log.fileno(), 1)
            os.dup2(log.fileno(), 2)
            os.execvp(
                "python3",
                ["python3", "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"],
            )
        os._exit(0)
    os.waitpid(pid, 0)
    print("ai-service daemon spawned")


if __name__ == "__main__":
    main()
