import { useCallback, useEffect, useRef, useState } from "react";

// The audio context is only created by an explicit click. Nothing is fetched.
function cheer(ctx, wicket) {
  const now = ctx.currentTime;
  const bat = ctx.createOscillator(),
    hit = ctx.createGain();
  bat.frequency.setValueAtTime(wicket ? 780 : 440, now);
  bat.frequency.exponentialRampToValueAtTime(90, now + 0.06);
  hit.gain.setValueAtTime(0.15, now);
  hit.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
  bat.connect(hit).connect(ctx.destination);
  bat.start(now);
  bat.stop(now + 0.09);

  const crowd = ctx.createBufferSource();
  crowd.buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const noise = crowd.buffer.getChannelData(0);
  for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
  const filter = ctx.createBiquadFilter(),
    volume = ctx.createGain();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(630, now);
  filter.frequency.linearRampToValueAtTime(wicket ? 1150 : 950, now + 0.45);
  volume.gain.setValueAtTime(0, now);
  volume.gain.linearRampToValueAtTime(0.2, now + 0.18);
  volume.gain.exponentialRampToValueAtTime(0.001, now + 0.98);
  crowd.connect(filter).connect(volume).connect(ctx.destination);
  crowd.start(now);
}

export default function useEffects() {
  const audio = useRef(null),
    enabled = useRef(false);
  const [soundOn, setSound] = useState(false);
  const [soundError, setError] = useState("");
  const stop = useCallback(() => {
    if (enabled.current) navigator.vibrate?.(0);
    enabled.current = false;
    audio.current?.close().catch(() => {});
    audio.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  function toggleSound() {
    setError("");
    if (enabled.current) {
      stop();
      setSound(false);
      return;
    }
    const Context = window.AudioContext || window.webkitAudioContext;
    try {
      if (Context) {
        audio.current = new Context();
        audio.current.resume().catch(() => {
          setError("Audio is blocked in this browser.");
          stop();
          setSound(false);
        });
      } else if (!navigator.vibrate) {
        setError("Audio and haptics are unavailable in this browser.");
        return;
      }
      enabled.current = true;
      setSound(true);
    } catch {
      setError("Audio is unavailable in this browser.");
    }
  }
  const playEvent = useCallback((ball) => {
    if (
      !enabled.current ||
      document.hidden ||
      (!ball.isWicket && ball.batterRuns !== 6)
    )
      return;
    try {
      if (audio.current?.state === "running")
        cheer(audio.current, ball.isWicket);
      navigator.vibrate?.(ball.isWicket ? [65, 40, 70] : 80);
    } catch {
      /* Device effects must never interrupt delivery processing. */
    }
  }, []);
  return { soundOn, toggleSound, playEvent, soundError };
}
