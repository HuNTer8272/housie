"use client";

import { io, type Socket } from "socket.io-client";
import type { ClientToServer, ServerToClient } from "@/game/types";

let socket: Socket<ServerToClient, ClientToServer> | null = null;

/** One connection per tab, shared by every page. */
export function getSocket() {
  if (!socket) socket = io({ autoConnect: true });
  return socket;
}
