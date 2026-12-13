import { useEffect, useState } from "react";
import { Network } from "@capacitor/network";

export function useNetwork() {
  const [online, setOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    let mounted = true;

    Network.getStatus()
      .then((s) => {
        if (mounted) {
          setOnline(
            s.connected &&
              (typeof navigator === "undefined" || navigator.onLine),
          );
        }
      })
      .catch(() => {
        if (mounted && typeof navigator !== "undefined") {
          setOnline(navigator.onLine);
        }
      });

    const handle = Network.addListener("networkStatusChange", (s) => {
      if (mounted) {
        setOnline(
          s.connected &&
            (typeof navigator === "undefined" || navigator.onLine),
        );
      }
    });

    const handleOnline = () => {
      if (mounted) setOnline(true);
    };
    const handleOffline = () => {
      if (mounted) setOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      mounted = false;
      handle.then((h) => h.remove()).catch(() => {});
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return online;
}
