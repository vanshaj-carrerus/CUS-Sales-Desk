"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Compass, ImagePlus, Moon, RotateCcw, Sun, Trash2 } from "lucide-react";
import { Button, Card, CardHeader, EmptyState, HEX_INPUT_CLASS, IconButton, PageHeader, SegmentedControl, cn, stagger } from "@/components/ui/primitives";
import { useAppearance } from "@/hooks/useAppearance";
import { useToast } from "@/hooks/useToast";
import {
  BACKGROUND_TYPES,
  COLOR_FIELDS,
  DEFAULT_CANVAS,
  DEFAULT_SETTINGS,
  HEX,
  LIMITS,
  backgroundImageUrl,
  contrastWarnings,
  effectiveColor,
  type BackgroundSettings,
  type BackgroundType,
  type ColorKey,
  type ThemeMode,
} from "@/lib/appearance";
import { useTour } from "@/components/tour/TourProvider";
import { prepareImage } from "@/lib/image";

const MODE_OPTIONS: ReadonlyArray<{ value: ThemeMode; label: string }> = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];

const BACKGROUND_LABELS: Record<BackgroundType, string> = { default: "Default", color: "Solid colour", image: "My image" };
const BACKGROUND_OPTIONS = BACKGROUND_TYPES.map((value) => ({ value, label: BACKGROUND_LABELS[value] }));

const kb = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** A colour swatch plus a hex field. Typing only applies once the value is a complete #rrggbb. */
function ColorControl({ label, hint, value, custom, onChange, onReset }: { label: string; hint?: string; value: string; custom: boolean; onChange: (hex: string) => void; onReset?: () => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <input
        type="color"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="size-10 shrink-0 cursor-pointer rounded-lg border border-line bg-transparent p-0.5"
      />
      <div className="min-w-0 flex-1 basis-32">
        <p className="text-sm font-medium text-ink">{label}</p>
        {hint ? <p className="truncate text-xs text-ink-faint">{hint}</p> : null}
      </div>
      <input
        aria-label={`${label} hex value`}
        value={text ?? value}
        maxLength={7}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          if (HEX.test(e.target.value)) onChange(e.target.value.toLowerCase());
        }}
        onBlur={() => setText(null)}
        className={cn(HEX_INPUT_CLASS, "max-[410px]:ml-[3.25rem]")}
      />
      {onReset ? (
        <IconButton label={`Reset ${label}`} title="Back to default" disabled={!custom} onClick={onReset}>
          <RotateCcw />
        </IconButton>
      ) : null}
    </div>
  );
}

function Slider({ label, value, min, max, unit, onChange }: { label: string; value: number; min: number; max: number; unit: string; onChange: (value: number) => void }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex justify-between text-xs font-medium text-ink-muted">
        {label}
        <span className="tabular-nums text-ink">
          {value}
          {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
    </label>
  );
}

export function SettingsPage() {
  const { settings, backgrounds, status, dirty, preview, save, setMode, uploadBackground, deleteBackground } = useAppearance();
  const { notify } = useToast();
  const { start: startTour } = useTour();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // Leaving the page without saving drops the preview.
  useEffect(() => () => preview(null), [preview]);

  const mode = settings.mode;
  const bg = settings.background;
  const modeColors = settings.colors[mode];
  const warnings = contrastWarnings(settings);

  const setColor = (key: ColorKey, hex: string | null) => {
    const next = { ...modeColors };
    if (hex) next[key] = hex;
    else delete next[key];
    preview({ ...settings, colors: { ...settings.colors, [mode]: next } });
  };
  const setBackground = (patch: Partial<BackgroundSettings>) => preview({ ...settings, background: { ...bg, ...patch } });

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const info = await uploadBackground(await prepareImage(file), file.name);
      setBackground({ type: "image", imageId: info.id });
      notify({ tone: "success", title: "Image added", description: "Preview it below, then save to keep it as your background." });
    } catch (err) {
      notify({ tone: "error", title: "Couldn't add the image", description: err instanceof Error ? err.message : undefined });
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteBackground(id);
      notify({ tone: "success", title: "Image deleted" });
    } catch (err) {
      notify({ tone: "error", title: "Couldn't delete the image", description: err instanceof Error ? err.message : undefined });
    } finally {
      setConfirmDelete(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await save(settings);
      notify({ tone: "success", title: "Settings saved" });
    } catch (err) {
      notify({ tone: "error", title: "Couldn't save your settings", description: err instanceof Error ? err.message : undefined });
    } finally {
      setSaving(false);
    }
  };

  if (status === "loading") {
    return (
      <>
        <PageHeader title="Settings" description="Make the Sales Desk look the way you like." />
        <div className="space-y-4" aria-busy>
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="h-40 skeleton rounded-2xl" />
          ))}
        </div>
      </>
    );
  }
  if (status === "error") {
    return (
      <>
        <PageHeader title="Settings" description="Make the Sales Desk look the way you like." />
        <Card>
          <EmptyState title="Couldn't load your settings" description="Check your connection and reload the page." />
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Settings" description="Your theme, colours and background. They're saved to your account, so they follow you to any device." />

      <div className="space-y-6 pb-24">
        <Card className="stagger-in" style={stagger(0)}>
          <CardHeader title="Theme" description="Switches straight away." />
          <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
            <SegmentedControl label="Theme" value={mode} options={MODE_OPTIONS} onChange={setMode} className="max-sm:w-full" />
            <p className="flex items-center gap-2 text-sm text-ink-muted">
              {mode === "dark" ? <Moon className="size-4" /> : <Sun className="size-4" />}
              Colours below are kept separately for each theme.
            </p>
          </div>
        </Card>

        <Card className="stagger-in" style={stagger(1)}>
          <CardHeader
            title="Colours"
            description={`You're editing the ${mode} theme. Switch the theme above to edit the other one.`}
            action={
              <Button variant="ghost" disabled={Object.keys(modeColors).length === 0} onClick={() => preview({ ...settings, colors: { ...settings.colors, [mode]: {} } })}>
                <RotateCcw className="size-4" /> Reset colours
              </Button>
            }
          />
          <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
            {COLOR_FIELDS.map((f) => (
              <ColorControl
                key={f.key}
                label={f.label}
                hint={f.hint}
                value={effectiveColor(settings, mode, f.key)}
                custom={modeColors[f.key] !== undefined}
                onChange={(hex) => setColor(f.key, hex)}
                onReset={() => setColor(f.key, null)}
              />
            ))}
          </div>
          {warnings.length > 0 ? (
            <div role="status" className="mx-5 mb-5 flex items-start gap-2 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-ink">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />
              <ul className="space-y-0.5">
                {warnings.map((w) => (
                  <li key={w.message}>
                    {w.message} (contrast {w.ratio.toFixed(1)}:1; 4.5:1 or more is easiest to read).
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>

        <Card className="stagger-in" style={stagger(2)}>
          <CardHeader title="Background" description="The default is the built-in background. Or pick a colour, or upload your own image." />
          <div className="space-y-5 p-5">
            <SegmentedControl label="Background type" value={bg.type} options={BACKGROUND_OPTIONS} onChange={(type) => setBackground({ type })} className="w-full sm:w-auto" />

            {bg.type === "color" ? (
              <div className="max-w-md">
                <ColorControl label="Background colour" hint="Behind everything on the page" value={bg.color} custom onChange={(hex) => setBackground({ color: hex })} />
                <button
                  type="button"
                  className="mt-2 text-xs text-ink-faint underline-offset-2 hover:text-ink hover:underline"
                  onClick={() => setBackground({ color: DEFAULT_CANVAS[mode] })}
                >
                  Use the {mode} theme&apos;s own colour ({DEFAULT_CANVAS[mode]})
                </button>
              </div>
            ) : null}

            {bg.type === "image" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Button onClick={() => fileInput.current?.click()} disabled={uploading || backgrounds.length >= LIMITS.maxImages}>
                    <ImagePlus className="size-4" /> {uploading ? "Uploading…" : "Upload an image"}
                  </Button>
                  <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void handleUpload(e.target.files?.[0])} />
                  <p className="text-xs text-ink-faint">
                    JPEG, PNG or WebP. Large photos are shrunk for you. {backgrounds.length} of {LIMITS.maxImages} used.
                  </p>
                </div>

                {backgrounds.length === 0 ? (
                  <EmptyState title="No images yet" description="Upload a picture and it will appear here. Only you can see your images." />
                ) : (
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {backgrounds.map((img) => {
                      const selected = bg.imageId === img.id;
                      return (
                        <li key={img.id} className="group fade-in relative">
                          <button
                            type="button"
                            aria-pressed={selected}
                            aria-label={`Use ${img.name} as background`}
                            onClick={() => setBackground({ imageId: img.id })}
                            className={cn(
                              "block aspect-video w-full overflow-hidden rounded-xl border-2 bg-hover transition",
                              selected ? "border-accent" : "border-transparent hover:border-line-strong",
                            )}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-gated image served by our API */}
                            <img src={backgroundImageUrl(img.id)} alt="" loading="lazy" className="size-full object-cover" />
                          </button>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <p className="min-w-0 truncate text-xs text-ink-muted" title={img.name}>
                              {img.name} · {kb(img.size)}
                            </p>
                            {confirmDelete === img.id ? (
                              <span className="flex shrink-0 gap-1">
                                <Button variant="danger" className="h-7 px-2 text-xs" onClick={() => void handleDelete(img.id)}>
                                  Delete
                                </Button>
                                <Button variant="ghost" className="h-7 px-2 text-xs" onClick={() => setConfirmDelete(null)}>
                                  Keep
                                </Button>
                              </span>
                            ) : (
                              <IconButton variant="danger" label={`Delete ${img.name}`} title="Delete image" onClick={() => setConfirmDelete(img.id)}>
                                <Trash2 />
                              </IconButton>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Slider label={mode === "dark" ? "Darken image" : "Lighten image"} value={bg.dim} min={LIMITS.dim.min} max={LIMITS.dim.max} unit="%" onChange={(dim) => setBackground({ dim })} />
                  <Slider label="Blur" value={bg.blur} min={LIMITS.blur.min} max={LIMITS.blur.max} unit="px" onChange={(blur) => setBackground({ blur })} />
                </div>
              </div>
            ) : null}

            {bg.type !== "default" ? (
              <div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Slider
                    label="Card opacity"
                    value={settings.cardOpacity}
                    min={LIMITS.cardOpacity.min}
                    max={LIMITS.cardOpacity.max}
                    unit="%"
                    onChange={(cardOpacity) => preview({ ...settings, cardOpacity })}
                  />
                  <Slider
                    label="Card background blur"
                    value={settings.cardBlur}
                    min={LIMITS.cardBlur.min}
                    max={LIMITS.cardBlur.max}
                    unit="px"
                    onChange={(cardBlur) => preview({ ...settings, cardBlur })}
                  />
                </div>
                <p className="mt-1 text-xs text-ink-faint">
                  Lower the opacity to let your background show through the cards. The blur softens what&apos;s behind them and only shows once cards are
                  see-through; set it to 0 for a perfectly sharp view.
                </p>
              </div>
            ) : null}
          </div>
        </Card>

        <Card className="stagger-in" style={stagger(3)}>
          <CardHeader title="Sidebar" description="The side menu on desktop, and the top and bottom bars on mobile. Pick its colour under Colours." />
          <div className="p-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Slider
                label="Sidebar opacity"
                value={settings.sidebarOpacity}
                min={LIMITS.sidebarOpacity.min}
                max={LIMITS.sidebarOpacity.max}
                unit="%"
                onChange={(sidebarOpacity) => preview({ ...settings, sidebarOpacity })}
              />
              <Slider
                label="Sidebar background blur"
                value={settings.sidebarBlur}
                min={LIMITS.sidebarBlur.min}
                max={LIMITS.sidebarBlur.max}
                unit="px"
                onChange={(sidebarBlur) => preview({ ...settings, sidebarBlur })}
              />
            </div>
            <p className="mt-1 text-xs text-ink-faint">
              Lower the opacity to let the page behind show through. The blur only shows once the sidebar is see-through.
            </p>
          </div>
        </Card>

        <Card className="stagger-in" style={stagger(4)}>
          <CardHeader title="Guided tour" description="A quick walk through the screens and what each field is for." />
          <div className="p-5">
            <Button onClick={startTour}>
              <Compass className="size-4" /> Take the tour
            </Button>
          </div>
        </Card>

        <div className="flex justify-end">
          <Button variant="ghost" onClick={() => preview({ ...DEFAULT_SETTINGS, mode, background: { ...DEFAULT_SETTINGS.background } })}>
            <RotateCcw className="size-4" /> Reset everything to default
          </Button>
        </div>
      </div>

      {dirty ? (
        <div className="fixed inset-x-0 bottom-[4.5rem] z-40 flex justify-center px-4 lg:bottom-6 lg:left-64">
          <div className="rise-in flex w-full max-w-xl flex-col gap-3 rounded-2xl border border-line-strong bg-elevated px-4 py-3 shadow-2xl sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-ink">You have unsaved changes. This is a preview.</p>
            <div className="flex shrink-0 gap-2 max-sm:[&>*]:flex-1">
              <Button onClick={() => preview(null)} disabled={saving}>
                Discard
              </Button>
              <Button variant="primary" onClick={() => void handleSave()} disabled={saving}>
                {saving ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
