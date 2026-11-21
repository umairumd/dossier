"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Script from "next/script";
import { useRouter } from "next/navigation";

// The apply form. Questions come from the opening's published form in
// Dossier. On submit: the spam check and limits ("start"), each file goes
// straight to private storage, then the answers ("finish"). Dossier checks
// everything again; nothing here is trusted.

type QuestionType = "short_text" | "long_text" | "single_choice" | "multi_choice" | "yes_no" | "number" | "link" | "email" | "phone" | "date" | "file";
type Question = { id: string; label: string; help?: string; type: QuestionType; options?: string[]; required: boolean };
type PositionType = "full_time" | "internship" | "part_time";
type Opening = { slug: string; title: string; positionTypes: PositionType[]; questions: Question[] };

const POSITION_LABELS: Record<PositionType, string> = { full_time: "Full-time job", internship: "Internship", part_time: "Part-time" };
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

type Answer = string | string[];

export function ApplyForm({ openings, initialSlug, picker }: { openings: Opening[]; initialSlug: string | null; picker: boolean }) {
  const router = useRouter();
  const allTypes = useMemo(() => [...new Set(openings.flatMap((opening) => opening.positionTypes))], [openings]);
  const initial = openings.find((opening) => opening.slug === initialSlug) ?? null;
  const [positionType, setPositionType] = useState<PositionType | null>(allTypes.length === 1 ? allTypes[0] : initial?.positionTypes.length === 1 ? initial.positionTypes[0] : null);
  const [slug, setSlug] = useState<string | null>(initial?.slug ?? (openings.length === 1 ? openings[0].slug : null));
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [files, setFiles] = useState<Record<string, File>>({});
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

  const opening = openings.find((item) => item.slug === slug) ?? null;
  const roles = picker ? openings.filter((item) => !positionType || item.positionTypes.includes(positionType)) : openings;
  const needsType = opening ? opening.positionTypes.length > 1 : allTypes.length > 1;

  const renderWidget = useCallback(() => {
    if (!widget.current || !window.turnstile || widgetId.current || !siteKey) return;
    widgetId.current = window.turnstile.render(widget.current, {
      sitekey: siteKey,
      callback: (value) => setToken(value),
      "expired-callback": () => setToken(""),
    });
  }, [siteKey]);

  useEffect(() => {
    renderWidget();
  }, [renderWidget, opening]);

  function resetCheck() {
    setToken("");
    if (window.turnstile && widgetId.current) window.turnstile.reset(widgetId.current);
  }

  function set(id: string, value: Answer) {
    setAnswers((current) => ({ ...current, [id]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  function pickFile(id: string, file: File | null) {
    setErrors((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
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

  function localErrors(): Record<string, string> {
    const found: Record<string, string> = {};
    if (!opening) found.role = "Choose a role.";
    if (needsType && !positionType) found.position_type = "Choose one.";
    for (const question of opening?.questions ?? []) {
      if (!question.required) continue;
      if (question.type === "file") {
        if (!files[question.id]) found[question.id] = "Attach a file.";
        continue;
      }
      const value = answers[question.id];
      if (value === undefined || (Array.isArray(value) ? value.length === 0 : !value.trim())) found[question.id] = "This question is required.";
    }
    return found;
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

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBanner(null);
    const found = localErrors();
    if (Object.keys(found).length) {
      setErrors(found);
      setBanner("Check the highlighted answers.");
      document.getElementById(`q-${Object.keys(found)[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (siteKey && !token) return setBanner("Please complete the check that you're human.");
    if (!opening) return;
    setBusy("Sending…");
    try {
      const picked = opening.questions.filter((question) => question.type === "file" && files[question.id]);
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
        setErrors(start.fields ?? {});
        return setBanner(start.error ?? "Something went wrong. Please try again.");
      }
      for (const item of start.uploads as { questionId: string; url: string; contentType: string }[]) {
        setBusy("Uploading your files…");
        const ok = await upload(item.url, files[item.questionId], item.contentType, item.questionId);
        if (!ok) return setBanner("A file didn't upload. Check your connection and submit again.");
      }
      setBusy("Saving your application…");
      const payload: Record<string, Answer> = {};
      for (const question of opening.questions) if (question.type !== "file" && answers[question.id] !== undefined) payload[question.id] = answers[question.id];
      const finish = await fetch("/api/apply/finish", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ draftId: start.draftId, answers: payload, positionType, website: honeypot }),
      }).then((response) => response.json());
      if (!finish.ok) {
        setErrors(finish.fields ?? {});
        return setBanner(finish.error ?? "Something went wrong. Please try again.");
      }
      router.push(`/thanks?role=${encodeURIComponent(opening.title)}${finish.duplicate ? "&again=1" : ""}`);
    } catch {
      setBanner("Something went wrong. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      {siteKey && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" onReady={renderWidget} />}

      {picker && allTypes.length > 1 && (
        <div className="card section">
          <fieldset id="q-position_type">
            <legend className="label">
              What are you applying for? <span className="req">*</span>
            </legend>
            {allTypes.map((type) => (
              <label key={type} className={`option${positionType === type ? " on" : ""}`}>
                <input
                  type="radio"
                  name="position_type"
                  checked={positionType === type}
                  onChange={() => {
                    setPositionType(type);
                    if (opening && !opening.positionTypes.includes(type)) setSlug(null);
                  }}
                />
                {POSITION_LABELS[type]}
              </label>
            ))}
            {errors.position_type && <span className="error">{errors.position_type}</span>}
          </fieldset>
        </div>
      )}

      {picker && (
        <div className="card section">
          <div className="field" id="q-role">
            <label className="label" htmlFor="role">
              Role <span className="req">*</span>
            </label>
            <select id="role" value={slug ?? ""} onChange={(event) => setSlug(event.target.value || null)}>
              <option value="">Choose a role</option>
              {roles.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.title}
                </option>
              ))}
            </select>
            {errors.role && <span className="error">{errors.role}</span>}
          </div>
        </div>
      )}

      {!picker && needsType && opening && (
        <div className="card section">
          <fieldset id="q-position_type">
            <legend className="label">
              What are you applying for? <span className="req">*</span>
            </legend>
            {opening.positionTypes.map((type) => (
              <label key={type} className={`option${positionType === type ? " on" : ""}`}>
                <input type="radio" name="position_type" checked={positionType === type} onChange={() => setPositionType(type)} />
                {POSITION_LABELS[type]}
              </label>
            ))}
            {errors.position_type && <span className="error">{errors.position_type}</span>}
          </fieldset>
        </div>
      )}

      {opening && (
        <div className="card section">
          {opening.questions.map((question) => (
            <QuestionField
              key={`${opening.slug}-${question.id}`}
              question={question}
              value={answers[question.id]}
              file={files[question.id] ?? null}
              progress={progress[question.id]}
              error={errors[question.id]}
              onChange={(value) => set(question.id, value)}
              onFile={(file) => pickFile(question.id, file)}
            />
          ))}
        </div>
      )}

      <div className="hp" aria-hidden="true">
        <label htmlFor="website">Website</label>
        <input id="website" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(event) => setHoneypot(event.target.value)} />
      </div>

      {opening && <div ref={widget} />}
      {banner && (
        <p className="banner" role="alert">
          {banner}
        </p>
      )}
      <button type="submit" className="btn block" disabled={busy !== null || !opening}>
        {busy ?? "Submit application"}
      </button>
      <p className="muted" style={{ fontSize: 13, textAlign: "center", margin: 0 }}>
        We use your details only to review your application. You&apos;ll get a confirmation email.
      </p>
    </form>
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
}: {
  question: Question;
  value: Answer | undefined;
  file: File | null;
  progress: number | undefined;
  error: string | undefined;
  onChange: (value: Answer) => void;
  onFile: (file: File | null) => void;
}) {
  const id = `q-${question.id}`;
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
    return (
      <fieldset id={id}>
        <legend className="label">
          {label}
          {multi && <span className="help" style={{ display: "block", fontWeight: 400 }}>Choose all that apply</span>}
        </legend>
        {help}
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
        {err}
      </fieldset>
    );
  }

  if (question.type === "file") {
    return (
      <div className="field" id={id}>
        <span className="label">{label}</span>
        <span className="help">{question.help ?? "PDF, Word (.docx), JPG or PNG, up to 10 MB. No sign-in needed."}</span>
        {file ? (
          <div className="file">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.name}</div>
              {progress !== undefined && (
                <div className="bar">
                  <span style={{ width: `${progress}%` }} />
                </div>
              )}
            </div>
            <button type="button" className="btn secondary" style={{ minHeight: 36, padding: "0 12px" }} onClick={() => onFile(null)}>
              Remove
            </button>
          </div>
        ) : (
          <input type="file" accept={ACCEPT} aria-label={question.label} onChange={(event) => onFile(event.target.files?.[0] ?? null)} />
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
          maxLength={question.type === "link" ? 500 : 500}
          placeholder={question.type === "link" ? "https://" : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {question.type === "long_text" && <span className="help" style={{ alignSelf: "flex-end" }}>{text.length.toLocaleString("en-US")} / 5,000</span>}
      {err}
    </div>
  );
}
