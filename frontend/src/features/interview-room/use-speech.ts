"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** The part of the browser's speech recognition we use. It is not in TypeScript's DOM types. */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
}

const recognizer = () => {
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const never = () => () => {};
/** True only in the browser, and only where the feature exists. */
const useSupport = (check: () => boolean) => useSyncExternalStore(never, check, () => false);

/** Speak instead of typing. Finished phrases go to `onText`; there is no recording. */
export function useDictation(onText: (text: string) => void) {
  const supported = useSupport(() => !!recognizer());
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const session = useRef<Recognition | null>(null);
  const send = useRef(onText);
  useEffect(() => {
    send.current = onText;
  });

  const stop = useCallback(() => {
    session.current?.stop();
    session.current = null;
    setOn(false);
  }, []);

  const start = useCallback(() => {
    const Make = recognizer();
    if (!Make || session.current) return;
    const r = new Make();
    r.lang = navigator.language || "en-US";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) send.current(e.results[i][0].transcript.trim());
    };
    r.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted")
        setProblem(e.error === "not-allowed" ? "The microphone is blocked. Allow it in your browser, or type your answer." : "Dictation stopped working. Type your answer instead.");
    };
    r.onend = () => {
      if (session.current === r) session.current = null;
      setOn(false);
    };
    session.current = r;
    setProblem(null);
    setOn(true);
    r.start();
  }, []);

  useEffect(() => stop, [stop]);
  return { supported, on, problem, start, stop };
}

/** Reads the interviewer's words out loud, when the person turns that on. */
export function useReadAloud() {
  const supported = useSupport(() => "speechSynthesis" in window);
  const [on, setOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const hush = useCallback(() => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);
  const say = useCallback(
    (text: string) => {
      hush();
      const words = new SpeechSynthesisUtterance(text);
      words.lang = "en";
      words.onstart = () => setSpeaking(true);
      words.onend = words.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(words);
    },
    [hush],
  );
  const toggle = useCallback(
    (text: string) => {
      setOn(!on);
      if (on) hush();
      else say(text); // a click is also what browsers require before a page may speak
    },
    [on, hush, say],
  );

  useEffect(() => hush, [hush]);
  return { supported, on, speaking, say, hush, toggle };
}
