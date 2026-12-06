/**
 * Briefing editing in the Tour Editor (Phase 3): per language, a title and
 * Markdown text for the tour, Markdown text for a leg, with a live preview.
 * Drafts of every language are kept while switching, and saved together.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BriefingFactField, CommonKey, TourLimit, type TourBriefing } from '@xtour/core';
import { Markdown } from './MarkdownText';
import { briefingLanguages, languageName } from './briefing-view';

/** An airport for the examples of fact references in the help line. */
const FactExampleIdent = 'UKLL';
const factExample = (field?: BriefingFactField): string =>
  `{{${FactExampleIdent}${field === undefined ? '' : ` ${field}`}}}`;

function LanguageSelect({
  value,
  languages,
  filled,
  onChange,
}: {
  value: string;
  languages: readonly string[];
  /** Languages that have text: marked in the list. */
  filled: ReadonlySet<string>;
  onChange: (language: string) => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <label>
      <span>{t(CommonKey.briefingLanguage)}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {languages.map((code) => (
          <option key={code} value={code}>
            {filled.has(code) ? '● ' : ''}
            {languageName(code, i18n.language)} ({code})
          </option>
        ))}
      </select>
    </label>
  );
}

function TextWithPreview({
  text,
  headingBase,
  onChange,
}: {
  text: string;
  headingBase: number;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="briefing-columns">
      <label>
        <span>{t(CommonKey.briefingText)}</span>
        <textarea
          rows={10}
          value={text}
          maxLength={TourLimit.maxBookletLength}
          onChange={(event) => onChange(event.target.value)}
        />
        <small className="muted">{t(CommonKey.briefingHelp)}</small>
        <small className="muted">
          {t(CommonKey.briefingFactsHelp, {
            name: factExample(),
            elevation: factExample(BriefingFactField.elevation),
            runways: factExample(BriefingFactField.runways),
            frequencies: factExample(BriefingFactField.frequencies),
          })}
        </small>
      </label>
      <div className="briefing-preview" aria-live="polite">
        <span>{t(CommonKey.briefingPreview)}</span>
        {text.trim() === '' ? (
          <p className="muted">{t(CommonKey.briefingEmpty)}</p>
        ) : (
          <Markdown text={text} headingBase={headingBase} />
        )}
      </div>
    </div>
  );
}

const filledOf = <T,>(drafts: Readonly<Record<string, T>>, has: (value: T) => boolean) =>
  new Set(
    Object.entries(drafts)
      .filter(([, value]) => has(value))
      .map(([code]) => code),
  );

const TourHeadingBase = 4;
const LegHeadingBase = 5;

export function TourBriefingEditor({
  name,
  briefings,
  locales,
  busy,
  onSave,
}: {
  name: string;
  briefings: Readonly<Record<string, TourBriefing>> | undefined;
  locales: readonly string[];
  busy: boolean;
  onSave: (briefings: Record<string, TourBriefing>) => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const [drafts, setDrafts] = useState<Record<string, TourBriefing>>(() => ({
    ...briefings,
  }));
  const languages = briefingLanguages(i18n.language, locales, Object.keys(drafts));
  const [language, setLanguage] = useState(languages[0] ?? 'en');
  const draft = drafts[language] ?? { title: '', text: '' };
  const set = (change: Partial<TourBriefing>) =>
    setDrafts((current) => ({ ...current, [language]: { ...draft, ...change } }));
  const has = (briefing: TourBriefing) =>
    briefing.title.trim() !== '' || briefing.text.trim() !== '';

  return (
    <details className="briefing-editor">
      <summary>{t(CommonKey.briefingEdit)}</summary>
      <form
        className="rules-form"
        onSubmit={(event) => {
          event.preventDefault();
          void onSave(
            Object.fromEntries(Object.entries(drafts).filter(([, briefing]) => has(briefing))),
          );
        }}
      >
        <LanguageSelect
          value={language}
          languages={languages}
          filled={filledOf(drafts, has)}
          onChange={setLanguage}
        />
        <label>
          <span>{t(CommonKey.briefingTitleField)}</span>
          <input
            value={draft.title}
            placeholder={name}
            maxLength={TourLimit.maxNameLength}
            onChange={(event) => set({ title: event.target.value })}
          />
        </label>
        <div className="wide">
          <TextWithPreview
            text={draft.text}
            headingBase={TourHeadingBase}
            onChange={(text) => set({ text })}
          />
        </div>
        <p className="wide">
          <button type="submit" disabled={busy}>
            {t(CommonKey.briefingSave)}
          </button>
        </p>
      </form>
    </details>
  );
}

export function LegBriefingEditor({
  booklet,
  locales,
  busy,
  onSave,
}: {
  booklet: Readonly<Record<string, string>> | null;
  locales: readonly string[];
  busy: boolean;
  onSave: (booklet: Record<string, string> | null) => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const [drafts, setDrafts] = useState<Record<string, string>>(() => ({ ...booklet }));
  const languages = briefingLanguages(i18n.language, locales, Object.keys(drafts));
  const [language, setLanguage] = useState(languages[0] ?? 'en');
  const has = (text: string) => text.trim() !== '';

  return (
    <details className="briefing-editor">
      <summary>{t(CommonKey.briefingEditLeg)}</summary>
      <form
        className="rules-form"
        onSubmit={(event) => {
          event.preventDefault();
          const kept = Object.fromEntries(Object.entries(drafts).filter(([, text]) => has(text)));
          void onSave(Object.keys(kept).length === 0 ? null : kept);
        }}
      >
        <LanguageSelect
          value={language}
          languages={languages}
          filled={filledOf(drafts, has)}
          onChange={setLanguage}
        />
        <div className="wide">
          <TextWithPreview
            text={drafts[language] ?? ''}
            headingBase={LegHeadingBase}
            onChange={(text) => setDrafts((current) => ({ ...current, [language]: text }))}
          />
        </div>
        <p className="wide">
          <button type="submit" disabled={busy}>
            {t(CommonKey.briefingSave)}
          </button>
        </p>
      </form>
    </details>
  );
}
