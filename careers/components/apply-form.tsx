"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Script from "next/script";
import { useRouter } from "next/navigation";
import type { Opening, Question } from "@/lib/dossier";
import { stepsOf, type Answer } from "@/lib/form";
import { DEFAULT_COPY, type Copy, type CopyKey } from "@/lib/theme";

// The apply form, one section per step. The steps follow the applicant's
// answers (choosing "Internship" skips the full-time step). On submit: the
// spam check and limits ("start"), each file goes straight to private
// storage, then the answers ("finish"). Dossier checks everything again;
// nothing here is trusted.

const ACCEPT = ".pdf,.docx,.jpg,.jpeg,.png";
const TYPES: Record<string, string> = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };
const MAX_BYTES = 10 * 1024 * 1024;

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: { sitekey: string; callback: (token: string) => void; "expired-callback": () => void }) => string;
      reset: (id?: string) => void;
    };
  }
}

export function ApplyForm({
  opening,
  preset,
  source,
  campaign,
  copy,
}: {
  opening: Opening;
  /** Answers the link already gave (?position=, ?source=); their questions are skipped. */
  preset: Record<string, string>;
  source: string | null;
  campaign: string | null;
  /** The site's words, from Dossier. */
  copy: Copy;
}) {
  const say = (key: CopyKey) => copy[key] ?? DEFAULT_COPY[key];
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, Answer>>(preset);
  const [files, setFiles] = useState<Record<string, File>>({});
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [token, setToken] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

  const skip = useMemo(() => new Set(Object.keys(preset)), [preset]);
  const fileAnswers = useMemo(() => Object.fromEntries(Object.keys(files).map((id) => [id, files[id].name])), [files]);
  const steps = useMemo(() => stepsOf(opening.questions, { ...answers, ...fileAnswers }, skip, copy.firstStep), [opening.questions, answers, fileAnswers, skip, copy.firstStep]);
  const at = Math.min(index, Math.max(steps.length - 1, 0));
  const step = steps[at];
  const last = at === steps.length - 1;

  const renderWidget = useCallback(() => {
    if (!widget.current || !window.turnstile || widgetId.current || !siteKey) return;
    widgetId.current = window.turnstile.render(widget.current, {
      sitekey: siteKey,
      callback: (value) => setToken(value),
      "expired-callback": () => setToken(""),
    });
  }, [siteKey]);

  useEffect(() => {
    if (last) renderWidget();
  }, [last, renderWidget]);

  function goTo(next: number) {
    setIndex(next);
    setBanner(null);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function clearError(id: string) {
    setErrors((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  function set(id: string, value: Answer) {
    setAnswers((current) => ({ ...current, [id]: value }));
    clearError(id);
  }

  function pickFile(id: string, file: File | null) {
    clearError(id);
    if (!file) {
      setFiles((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      return;
    }
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!TYPES[extension]) return setErrors((current) => ({ ...current, [id]: "Upload a PDF, Word (.docx), JPG or PNG file." }));
    if (file.size > MAX_BYTES) return setErrors((current) => ({ ...current, [id]: "Files can be up to 10 MB." }));
    if (file.size === 0) return setErrors((current) => ({ ...current, [id]: "That file is empty." }));
    setFiles((current) => ({ ...current, [id]: file }));
  }

  /** The checks a person can fix now; Dossier makes the full ones on submit. */
  function stepErrors(questions: Question[]): Record<string, string> {
    const found: Record<string, string> = {};
    for (const question of questions) {
      if (question.type === "file") {
        if (question.required && !files[question.id]) found[question.id] = "Attach a file.";
        continue;
      }
      const value = answers[question.id];
      const empty = value === undefined || (Array.isArray(value) ? value.length === 0 : !value.trim());
      if (empty) {
        if (question.required) found[question.id] = "This question is required.";
        continue;
      }
      const text = typeof value === "string" ? value.trim() : "";
      if (question.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) found[question.id] = "Enter an email address like name@example.com.";
      if (question.type === "link" && !/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text)) found[question.id] = "Enter a link, like behance.net/yourname.";
      if (question.type === "phone" && text.replace(/\D/g, "").length < 10) found[question.id] = "Enter your full number, like 0300 1234567.";
    }
    return found;
  }

  function next() {
    if (!step) return;
    const found = stepErrors(step.questions);
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(`q-${Object.keys(found)[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (last) void submit();
    else goTo(at + 1);
  }

  function upload(url: string, file: File, contentType: string, questionId: string): Promise<boolean> {
    return new Promise((resolve) => {
      const request = new XMLHttpRequest();
      request.open("PUT", url);
      request.setRequestHeader("Content-Type", contentType);
      request.upload.onprogress = (event) => {
        if (event.lengthComputable) setProgress((current) => ({ ...current, [questionId]: Math.round((event.loaded / event.total) * 100) }));
      };
      request.onload = () => resolve(request.status >= 200 && request.status < 300);
      request.onerror = () => resolve(false);
      request.send(file);
    });
  }

  function resetCheck() {
    setToken("");
    if (window.turnstile && widgetId.current) window.turnstile.reset(widgetId.current);
  }

  /** Server errors may be about an earlier step: go back to the first one with a problem. */
  function showServerErrors(fields: Record<string, string>) {
    setErrors(fields);
    const first = steps.findIndex((item) => item.questions.some((question) => question.id in fields));
    if (first >= 0 && first !== at) setIndex(first);
  }

  async function submit() {
    setBanner(null);
    if (siteKey && !token) return setBanner("Please complete the check that you're human, just above the button.");
    setBusy("Sending…");
    try {
      const asked = steps.flatMap((item) => item.questions);
      const picked = asked.filter((question) => question.type === "file" && files[question.id]);
      const start = await fetch("/api/apply/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug: opening.slug,
          turnstileToken: token,
          files: picked.map((question) => {
            const file = files[question.id];
            return { questionId: question.id, name: file.name, contentType: TYPES[file.name.split(".").pop()!.toLowerCase()], sizeBytes: file.size };
          }),
        }),
      }).then((response) => response.json());
      resetCheck();
      if (!start.ok) {
        showServerErrors(start.fields ?? {});
        return setBanner(start.error ?? "Something went wrong. Please try again.");
      }
      for (const item of start.uploads as { questionId: string; url: string; contentType: string }[]) {
        setBusy("Uploading your files…");
        const ok = await upload(item.url, files[item.questionId], item.contentType, item.questionId);
        if (!ok) return setBanner("A file didn't upload. Check your connection and submit again.");
      }
      setBusy("Saving your application…");
      const payload: Record<string, Answer> = {};
      for (const question of opening.questions) if (question.type !== "file" && question.type !== "section" && answers[question.id] !== undefined) payload[question.id] = answers[question.id];
      const finish = await fetch("/api/apply/finish", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ draftId: start.draftId, answers: payload, positionType: null, website: honeypot, source, campaign }),
      }).then((response) => response.json());
      if (!finish.ok) {
        showServerErrors(finish.fields ?? {});
        return setBanner(finish.error ?? "Something went wrong. Please try again.");
      }
      router.push(`/thanks?role=${encodeURIComponent(opening.title)}${finish.duplicate ? "&again=1" : ""}`);
    } catch {
      setBanner("Something went wrong. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  if (!step) return <p className="paused">This form has no questions yet.</p>;

  return (
    <div className="panel" ref={top} style={{ scrollMarginTop: 90 }}>
      {siteKey && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" onReady={renderWidget} />}
      <div className="steps-head">
        <h2>{step.title}</h2>
        <span>
          Step {at + 1} of {steps.length}
        </span>
      </div>
      <div className="progress" aria-hidden>
        {steps.map((item, position) => (
          <span key={`${item.title}-${position}`} className={position <= at ? "done" : ""} />
        ))}
      </div>

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          next();
        }}
      >
        {step.questions.map((question) => (
          <QuestionField
            key={question.id}
            question={question}
            value={answers[question.id]}
            file={files[question.id] ?? null}
            progress={progress[question.id]}
            error={errors[question.id]}
            onChange={(value) => set(question.id, value)}
            onFile={(file) => pickFile(question.id, file)}
            words={{ dropFile: say("dropFile"), fileTypes: say("fileTypes") }}
          />
        ))}

        <div className="hp" aria-hidden="true">
          <label htmlFor="website">Website</label>
          <input id="website" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(event) => setHoneypot(event.target.value)} />
        </div>

        {last && <div ref={widget} />}
        {banner && (
          <p className="banner" role="alert">
            {banner}
          </p>
        )}

        <div className="nav-row">
          <button type="button" className="link-btn" onClick={() => goTo(at - 1)} disabled={at === 0 || busy !== null}>
            ← {say("backButton")}
          </button>
          <button type="submit" className="btn" disabled={busy !== null}>
            {busy ?? (last ? say("sendButton") : `${say("nextButton")} →`)}
          </button>
        </div>
      </form>
      {last && copy.formNote && <p className="fine">{copy.formNote}</p>}
    </div>
  );
}

function QuestionField({
  question,
  value,
  file,
  progress,
  error,
  onChange,
  onFile,
  words,
}: {
  question: Question;
  value: Answer | undefined;
  file: File | null;
  progress: number | undefined;
  error: string | undefined;
  onChange: (value: Answer) => void;
  onFile: (file: File | null) => void;
  words: { dropFile: string; fileTypes: string };
}) {
  const id = `q-${question.id}`;
  const [over, setOver] = useState(false);
  const label = (
    <>
      {question.label}
      {question.required && <span className="req"> *</span>}
    </>
  );
  const help = question.help ? <span className="help">{question.help}</span> : null;
  const err = error ? <span className="error">{error}</span> : null;

  if (question.type === "single_choice" || question.type === "yes_no" || question.type === "multi_choice") {
    const options = question.type === "yes_no" ? ["Yes", "No"] : (question.options ?? []);
    const multi = question.type === "multi_choice";
    const picked = Array.isArray(value) ? value : value ? [value] : [];
    // A long single-choice list reads better as a dropdown.
    if (!multi && options.length > 7) {
      return (
        <div className="field">
          <label className="label" htmlFor={id}>
            {label}
          </label>
          {help}
          <select id={id} value={typeof value === "string" ? value : ""} onChange={(event) => onChange(event.target.value)}>
            <option value="">Choose one</option>
            {options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          {err}
        </div>
      );
    }
    return (
      <fieldset id={id}>
        <legend className="label">
          {label}
          {multi && <span className="help" style={{ display: "block", fontWeight: 400, marginTop: 2 }}>Choose all that apply</span>}
        </legend>
        {help}
        <div className={`options${question.type === "yes_no" ? " row" : ""}`}>
          {options.map((option) => {
            const on = picked.includes(option);
            return (
              <label key={option} className={`option${on ? " on" : ""}`}>
                <input
                  type={multi ? "checkbox" : "radio"}
                  name={question.id}
                  checked={on}
                  onChange={() => onChange(multi ? (on ? picked.filter((item) => item !== option) : [...picked, option]) : option)}
                />
                {option}
              </label>
            );
          })}
        </div>
        {err}
      </fieldset>
    );
  }

  if (question.type === "file") {
    return (
      <div className="field" id={id}>
        <span className="label">{label}</span>
        {help}
        {file ? (
          <div className="file">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="name">{file.name}</div>
              {progress !== undefined && (
                <div className="bar">
                  <span style={{ width: `${progress}%` }} />
                </div>
              )}
            </div>
            <button type="button" className="btn secondary" style={{ minHeight: 36, padding: "0 14px" }} onClick={() => onFile(null)}>
              Remove
            </button>
          </div>
        ) : (
          <label
            className={`drop${over ? " over" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setOver(false);
              onFile(event.dataTransfer.files?.[0] ?? null);
            }}
          >
            <strong>{words.dropFile}</strong>
            <span>{words.fileTypes}</span>
            <input type="file" accept={ACCEPT} className="hp" aria-label={question.label} onChange={(event) => onFile(event.target.files?.[0] ?? null)} />
          </label>
        )}
        {err}
      </div>
    );
  }

  const text = typeof value === "string" ? value : "";
  const inputType = { email: "email", phone: "tel", link: "url", number: "text", date: "date" }[question.type as string] ?? "text";
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {help}
      {question.type === "long_text" ? (
        <textarea id={id} value={text} maxLength={5000} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input
          id={id}
          type={inputType}
          inputMode={question.type === "number" ? "numeric" : question.type === "phone" ? "tel" : undefined}
          autoComplete={question.id === "full_name" ? "name" : question.id === "email" ? "email" : question.id === "phone" ? "tel" : question.id === "city" ? "address-level2" : undefined}
          value={text}
          maxLength={500}
          placeholder={question.type === "link" ? "https://" : question.type === "phone" ? "03XX XXXXXXX" : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {question.type === "long_text" && <span className="help" style={{ alignSelf: "flex-end", marginTop: 0 }}>{text.length.toLocaleString("en-US")} / 5,000</span>}
      {err}
    </div>
  );
}
