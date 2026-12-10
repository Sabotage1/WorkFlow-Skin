import { useCallback, useEffect, useRef, useState } from "react";

export function useFrontCamera() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [pending, setPending] = useState(false);
  const camera = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const generation = useRef(0);

  const release = useCallback(() => {
    generation.current += 1;
    camera.current?.getTracks().forEach((track) => track.stop());
    camera.current = null;
  }, []);

  useEffect(() => release, [release]);
  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
  }, [stream]);

  const stop = () => {
    release();
    setStream(null);
    setPending(false);
  };

  const start = async () => {
    release();
    const request = generation.current;
    setPending(true);
    try {
      const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      if (request !== generation.current) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      camera.current = next;
      setStream(next);
    } catch {
      if (request === generation.current) throw new Error("Camera unavailable. Check camera access or choose a photo.");
    } finally {
      if (request === generation.current) setPending(false);
    }
  };

  return { stream, pending, video, generation, start, stop };
}
