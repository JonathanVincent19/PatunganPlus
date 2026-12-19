"use client";

import * as React from "react";
import { getSupabaseBrowser } from "@/lib/supabase/browser";
import {
  getRoomChannelName,
  ROOM_BROADCAST_EVENT,
  type RoomBroadcastPayload,
} from "@/lib/supabase/realtime-types";
import type { RoomSnapshot } from "@/lib/supabase/types";

export type RealtimeConnectionStatus = "connecting" | "live" | "reconnecting" | "offline";

const TAB_CLIENT_ID_STORAGE_KEY = "patungan_tab_client_id";
const RESYNC_DEBOUNCE_MS = 300;

function generateTabClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useRoomRealtime(params: {
  roomId: string;
  roomSlug: string;
  enabled?: boolean;
  onSnapshot: (snapshot: RoomSnapshot) => void;
}): {
  status: RealtimeConnectionStatus;
  getClientId: () => string | undefined;
  syncNow: () => Promise<void>;
  scheduleDebouncedSync: () => void;
} {
  const { roomId, roomSlug, enabled = true, onSnapshot } = params;
  const [status, setStatus] = React.useState<RealtimeConnectionStatus>("connecting");

  const clientIdRef = React.useRef<string | undefined>(undefined);
  const debounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRequestIdRef = React.useRef(0);
  const onSnapshotRef = React.useRef(onSnapshot);

  React.useEffect(() => {
    onSnapshotRef.current = onSnapshot;
  }, [onSnapshot]);

  React.useEffect(() => {
    try {
      const existing = window.sessionStorage.getItem(TAB_CLIENT_ID_STORAGE_KEY);
      if (existing) {
        clientIdRef.current = existing;
      } else {
        const created = generateTabClientId();
        window.sessionStorage.setItem(TAB_CLIENT_ID_STORAGE_KEY, created);
        clientIdRef.current = created;
      }
    } catch {
      clientIdRef.current = generateTabClientId();
    }
  }, []);

  const syncNow = React.useCallback(async () => {
    const requestId = latestRequestIdRef.current + 1;
    latestRequestIdRef.current = requestId;

    try {
      const response = await fetch(`/api/rooms/${roomSlug}/state`, {
        method: "GET",
        cache: "no-store",
      });
      if (response.status === 404 && requestId === latestRequestIdRef.current) {
        const result = await response.json();
        if (result?.code === "ROOM_NOT_FOUND") window.location.reload();
        return;
      }
      if (!response.ok) return;

      const body = (await response.json()) as
        | { ok: true; data: RoomSnapshot }
        | { ok: false; error: string };

      if (requestId !== latestRequestIdRef.current) {
        return;
      }
      if (body.ok) {
        onSnapshotRef.current(body.data);
      }
    } catch {
      // Abaikan error network sementara; resync berikutnya akan dijalankan saat reconnect
    }
  }, [roomSlug]);

  const scheduleDebouncedSync = React.useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      void syncNow();
    }, RESYNC_DEBOUNCE_MS);
  }, [syncNow]);

  React.useEffect(() => {
    if (!enabled) {
      setStatus("live");
      return;
    }

    const handleOnline = () => {
      setStatus("reconnecting");
      void syncNow();
    };
    const handleOffline = () => {
      setStatus("offline");
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void syncNow();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    let supabase: ReturnType<typeof getSupabaseBrowser> | null = null;
    try {
      supabase = getSupabaseBrowser();
    } catch {
      setStatus("offline");
      return () => {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      };
    }

    if (!navigator.onLine) {
      setStatus("offline");
    } else {
      setStatus("connecting");
    }

    const channel = supabase
      .channel(getRoomChannelName(roomId))
      .on("broadcast", { event: ROOM_BROADCAST_EVENT }, (message) => {
        const incomingPayload = message.payload as RoomBroadcastPayload | undefined;
        const incomingSender = incomingPayload?.senderClientId;
        if (incomingSender && incomingSender === clientIdRef.current) {
          // Abaikan event dari tab sendiri agar Optimistic UI tidak flicker
          return;
        }
        scheduleDebouncedSync();
      })
      .subscribe((channelStatus) => {
        if (channelStatus === "SUBSCRIBED") {
          setStatus(navigator.onLine ? "live" : "offline");
        } else if (
          channelStatus === "TIMED_OUT" ||
          channelStatus === "CHANNEL_ERROR" ||
          channelStatus === "CLOSED"
        ) {
          setStatus(navigator.onLine ? "reconnecting" : "offline");
        }
      });

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
      if (supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [roomId, enabled, scheduleDebouncedSync, syncNow]);

  const getClientId = React.useCallback(() => clientIdRef.current, []);

  return { status, getClientId, syncNow, scheduleDebouncedSync };
}
