"use client";

import { useSyncExternalStore } from "react";

const key = "storage:device-alerts";
const listeners = new Set<() => void>();
/** Used when the browser refuses to store the choice. */
let remembered: boolean | null = null;

const isSupported = () =>
  typeof window !== "undefined" && "Notification" in window;

function isWanted() {
  if (remembered !== null) return remembered;
  try {
    return localStorage.getItem(key) === "on";
  } catch {
    return false;
  }
}

function setWanted(wanted: boolean) {
  try {
    localStorage.setItem(key, wanted ? "on" : "off");
    remembered = null;
  } catch {
    remembered = wanted;
  }
  listeners.forEach((listener) => listener());
}

type State = "unsupported" | "blocked" | "on" | "off";
function read(): State {
  if (!isSupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return isWanted() && Notification.permission === "granted" ? "on" : "off";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab may change the choice, and browser settings the permission.
  window.addEventListener("storage", listener);
  window.addEventListener("focus", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
    window.removeEventListener("focus", listener);
  };
}

/** Whether alerts also appear as system notifications on this device. */
export function useDeviceAlerts() {
  const state = useSyncExternalStore(subscribe, read, () => "off" as State);
  return {
    supported: state !== "unsupported",
    enabled: state === "on",
    /** The person has to allow notifications in the browser's own settings. */
    blocked: state === "blocked",
    async setEnabled(enabled: boolean) {
      if (!isSupported()) return;
      if (enabled && Notification.permission !== "granted") {
        try {
          await Notification.requestPermission();
        } catch {
          // The permission stays as it was, which the state below shows.
        }
      }
      setWanted(enabled && Notification.permission === "granted");
    },
  };
}

/** Shows a system notification if the app is out of sight and that is on. */
export function showOnDevice(
  title: string,
  { id, body, onOpen }: { id: string; body: string; onOpen: () => void },
) {
  if (!document.hidden || read() !== "on") return;
  try {
    const notification = new Notification(title, { body, tag: id });
    notification.onclick = () => {
      window.focus();
      notification.close();
      onOpen();
    };
  } catch {
    // Some phones only allow these from a service worker. The inbox has it.
  }
}
