"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessage, StatePayload } from "@/game/types";
import { clearSeat, getSeat, setSeat, type Profile } from "./profile";
import { getSocket } from "./socket";

export interface Toast {
  id: number;
  kind: "prize" | "bogey" | "info";
  text: string;
}

type Status = "idle" | "joining" | "seated" | "error" | "kicked";

/** Joins table `code` as `profile` (or the saved seat) and keeps the live state. */
export function useTable(code: string, profile: Profile | null) {
  const [state, setState] = useState<StatePayload | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(true);
  const toastId = useRef(0);

  const pushToast = useCallback((kind: Toast["kind"], text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "info" ? 3500 : 5500);
  }, []);

  useEffect(() => {
    if (!profile) return;
    const socket = getSocket();

    const join = () => {
      setStatus("joining");
      socket.emit("room:join", { code, name: profile.name, token: profile.token, playerId: getSeat(code) }, (res) => {
        if (res.ok) {
          setSeat(code, res.playerId);
          setStatus("seated");
        } else {
          setStatus("error");
          setError(res.error);
        }
      });
    };

    const onState = (p: StatePayload) => setState(p);
    const onChat = (m: ChatMessage) => setChat((c) => [...c.slice(-80), m]);
    const onHistory = (m: ChatMessage[]) => setChat(m);
    const onToast = (t: { kind: Toast["kind"]; text: string }) => pushToast(t.kind, t.text);
    const onKicked = () => {
      clearSeat(code);
      setStatus("kicked");
    };
    const onConnect = () => {
      setConnected(true);
      join(); // also re-seats after a dropped connection
    };
    const onDisconnect = () => setConnected(false);

    socket.on("state", onState);
    socket.on("chat", onChat);
    socket.on("chat:history", onHistory);
    socket.on("toast", onToast);
    socket.on("kicked", onKicked);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    if (socket.connected) join();

    return () => {
      socket.off("state", onState);
      socket.off("chat", onChat);
      socket.off("chat:history", onHistory);
      socket.off("toast", onToast);
      socket.off("kicked", onKicked);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
    // Rejoin only when the table or the identity changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, profile?.name, profile?.token]);

  const leave = useCallback(() => {
    getSocket().emit("room:leave");
    clearSeat(code);
  }, [code]);

  return { state, chat, toasts, status, error, connected, leave, pushToast, socket: getSocket() };
}
