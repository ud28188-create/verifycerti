import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Check, Plus, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";

type Brand = Database["public"]["Tables"]["brands"]["Row"];
type Template = Database["public"]["Tables"]["certificate_templates"]["Row"];
type TextElement = {
  id: string;
  text: string;
  x: number;
  y: number;
  fontSize: number;
  color: string;
  align: "left" | "center" | "right";
  fontFamily: "serif" | "sans";
  bold: boolean;
};

const defaultElements = (brand: Brand): TextElement[] => [
  { id: "issuer", text: "{{brand}}", x: 50, y: 16, fontSize: 14, color: brand.primary_color, align: "center", fontFamily: "sans", bold: true },
  { id: "title", text: "{{title}}", x: 50, y: 34, fontSize: 26, color: brand.primary_color, align: "center", fontFamily: "serif", bold: true },
  { id: "recipient", text: "{{recipient}}", x: 50, y: 52, fontSize: 30, color: "#263238", align: "center", fontFamily: "serif", bold: false },
  { id: "course", text: "{{course}}", x: 50, y: 66, fontSize: 16, color: brand.secondary_color, align: "center", fontFamily: "sans", bold: false },
  { id: "reference", text: "{{certificateId}}", x: 16, y: 88, fontSize: 10, color: brand.primary_color, align: "left", fontFamily: "sans", bold: false },
];

export function TemplateStudio({ template, brand, onClose, onSaved }: {
  template: Template;
  brand: Brand;
  onClose: () => void;
  onSaved: () => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [elements, setElements] = useState<TextElement[]>(() => readElements(template.template_configuration, brand));
  const [selectedId, setSelectedId] = useState(elements[0]?.id ?? null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [backgroundUrl, setBackgroundUrl] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const selectedElements = readElements(template.template_configuration, brand);
    setElements(selectedElements);
    setSelectedId(selectedElements[0]?.id ?? null);
  }, [brand, template]);

  useEffect(() => {
    let cancelled = false;
    const sign = async (bucket: string, path: string | null) => {
      if (!path) return null;
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
      return error ? null : data?.signedUrl ?? null;
    };
    void Promise.all([
      sign("certificate-admin-assets", template.background_file_path),
      sign("certificate-public-files", brand.logo_path),
    ]).then(([background, logo]) => {
      if (!cancelled) {
        setBackgroundUrl(background);
        setLogoUrl(logo);
      }
    });
    return () => { cancelled = true; };
  }, [brand.logo_path, template.background_file_path]);

  const selected = useMemo(() => elements.find((element) => element.id === selectedId) ?? null, [elements, selectedId]);
  const isPdfBackground = template.background_file_path?.toLowerCase().endsWith(".pdf") ?? false;

  const updateSelected = (updates: Partial<TextElement>) => {
    if (!selectedId) return;
    setElements((current) => current.map((element) => element.id === selectedId ? { ...element, ...updates } : element));
  };

  const addText = () => {
    const id = crypto.randomUUID();
    setElements((current) => [...current, { id, text: "Custom text", x: 50, y: 76, fontSize: 14, color: brand.primary_color, align: "center", fontFamily: "sans", bold: false }]);
    setSelectedId(id);
  };

  const removeSelected = () => {
    if (!selectedId) return;
    const next = elements.filter((element) => element.id !== selectedId);
    setElements(next);
    setSelectedId(next[0]?.id ?? null);
  };

  const moveSelected = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingId) return;
    const bounds = stageRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;
    const x = Math.max(2, Math.min(98, ((event.clientX - bounds.left) / bounds.width) * 100));
    const y = Math.max(4, Math.min(96, ((event.clientY - bounds.top) / bounds.height) * 100));
    setElements((current) => current.map((element) => element.id === draggingId ? { ...element, x, y } : element));
  };

  const saveLayout = async () => {
    setSaving(true);
    const configuration: Json = { elements: elements.map((element) => ({ ...element })) };
    const { error } = await supabase.from("certificate_templates").update({
      template_configuration: configuration,
      updated_at: new Date().toISOString(),
    }).eq("id", template.id);
    setSaving(false);
    if (error) {
      toast.error("The template layout could not be saved.");
      return;
    }
    toast.success("Template layout saved.");
    onSaved();
  };

  return (
    <section className="mt-8 border-t-2 border-primary pt-5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Template editor</p><h3 className="mt-1 font-semibold">{template.template_name}</h3><p className="mt-1 text-xs text-muted-foreground">Select text to edit it, then drag it into place.</p></div>
        <div className="flex gap-2"><Button type="button" variant="outline" size="sm" onClick={addText}><Plus aria-hidden="true" /> Add text</Button><Button type="button" size="sm" onClick={() => void saveLayout()} disabled={saving}><Save aria-hidden="true" /> {saving ? "Saving…" : "Save layout"}</Button><Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close template editor"><X aria-hidden="true" /></Button></div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_270px]">
        <div>
          <div
            ref={stageRef}
            className="relative aspect-[1.42] w-full touch-none overflow-hidden border border-border bg-card"
            onPointerMove={moveSelected}
            onPointerUp={() => setDraggingId(null)}
            onPointerCancel={() => setDraggingId(null)}
            aria-label="Certificate layout canvas"
          >
            {!isPdfBackground && backgroundUrl ? <img src={backgroundUrl} alt="Template background" className="absolute inset-0 size-full object-cover" draggable={false} /> : null}
            {brand.logo_path && logoUrl ? <img src={logoUrl} alt={`${brand.name} logo`} className="pointer-events-none absolute left-1/2 top-[7%] z-10 max-h-[9%] max-w-[16%] -translate-x-1/2 object-contain" /> : null}
            {isPdfBackground ? <div className="absolute inset-0 grid place-items-center bg-muted/50 text-xs text-muted-foreground">PDF background will be applied to the issued document.</div> : null}
            {elements.map((element) => (
              <Button
                key={element.id}
                type="button"
                variant="ghost"
                onClick={() => setSelectedId(element.id)}
                onPointerDown={(event) => {
                  event.preventDefault();
                  setSelectedId(element.id);
                  setDraggingId(element.id);
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                className={`absolute z-20 h-auto max-w-[90%] -translate-x-1/2 -translate-y-1/2 whitespace-normal rounded-sm border border-dashed px-2 py-1 text-center shadow-none ${selectedId === element.id ? "border-primary bg-background/85" : "border-transparent bg-background/60"}`}
                style={{
                  left: `${element.x}%`,
                  top: `${element.y}%`,
                  color: element.color,
                  fontSize: `${element.fontSize}px`,
                  fontFamily: element.fontFamily === "serif" ? "var(--app-font-serif)" : "var(--app-font-sans)",
                  fontWeight: element.bold ? 700 : 400,
                  textAlign: element.align,
                }}
              >
                {previewText(element.text, brand.name)}
              </Button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">QR verification code and certificate ID are added automatically at issue time.</p>
        </div>

        <aside className="space-y-4 border-t border-border pt-4 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Text elements</p>
            <div className="flex flex-wrap gap-2">{elements.map((element) => <Button key={element.id} type="button" size="sm" variant={selectedId === element.id ? "secondary" : "outline"} onClick={() => setSelectedId(element.id)}>{element.id === "recipient" ? "Recipient" : element.id === "title" ? "Title" : element.id === "issuer" ? "Issuer" : element.id === "course" ? "Course" : element.text.slice(0, 16)}</Button>)}</div>
          </div>
          {selected ? <div className="space-y-4 border-t border-border pt-4">
            <div className="space-y-2"><Label htmlFor="template-element-text">Text</Label><Input id="template-element-text" value={selected.text} onChange={(event) => updateSelected({ text: event.target.value })} /></div>
            <p className="-mt-2 text-[11px] leading-4 text-muted-foreground">Tokens: {"{{brand}}"}, {"{{title}}"}, {"{{recipient}}"}, {"{{course}}"}, {"{{certificateId}}"}</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2"><Label htmlFor="template-font-size">Font size</Label><Input id="template-font-size" type="number" min="8" max="52" value={selected.fontSize} onChange={(event) => updateSelected({ fontSize: Math.max(8, Math.min(52, Number(event.target.value) || 8)) })} /></div>
              <div className="space-y-2"><Label htmlFor="template-text-color">Text color</Label><Input id="template-text-color" type="color" value={selected.color} onChange={(event) => updateSelected({ color: event.target.value })} className="h-10 p-1" /></div>
            </div>
            <div className="space-y-2"><Label>Alignment</Label><Select value={selected.align} onValueChange={(value) => updateSelected({ align: value as TextElement["align"] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="left">Left</SelectItem><SelectItem value="center">Center</SelectItem><SelectItem value="right">Right</SelectItem></SelectContent></Select></div>
            <div className="space-y-2"><Label>Font family</Label><Select value={selected.fontFamily} onValueChange={(value) => updateSelected({ fontFamily: value as TextElement["fontFamily"] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="serif">Serif</SelectItem><SelectItem value="sans">Sans serif</SelectItem></SelectContent></Select></div>
            <div className="flex items-center justify-between border-t border-border pt-4"><Button type="button" variant="outline" size="sm" onClick={() => updateSelected({ bold: !selected.bold })}>{selected.bold ? "Regular weight" : "Bold weight"}</Button><Button type="button" variant="ghost" size="sm" onClick={removeSelected}><Trash2 aria-hidden="true" /> Delete</Button></div>
          </div> : <p className="text-sm text-muted-foreground">Add or select a text element to edit its content and style.</p>}
          <p className="flex items-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground"><Check className="size-4 text-primary" /> Brand logo and colors follow the selected issuer.</p>
        </aside>
      </div>
    </section>
  );
}

function readElements(configuration: Json, brand: Brand): TextElement[] {
  if (typeof configuration !== "object" || configuration === null || Array.isArray(configuration)) return defaultElements(brand);
  const stored = configuration["elements"];
  if (!Array.isArray(stored)) return defaultElements(brand);
  const parsed: TextElement[] = [];
  stored.forEach((value, index) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return;
    const id = typeof value["id"] === "string" ? value["id"] : `text-${index}`;
    const text = typeof value["text"] === "string" ? value["text"] : "Text";
    const align = value["align"] === "left" || value["align"] === "right" ? value["align"] : "center";
    const fontFamily = value["fontFamily"] === "serif" ? "serif" : "sans";
    parsed.push({
      id,
      text,
      x: typeof value["x"] === "number" ? value["x"] : 50,
      y: typeof value["y"] === "number" ? value["y"] : 50,
      fontSize: typeof value["fontSize"] === "number" ? value["fontSize"] : 14,
      color: typeof value["color"] === "string" ? value["color"] : brand.primary_color,
      align,
      fontFamily,
      bold: value["bold"] === true,
    });
  });
  return parsed.length ? parsed : defaultElements(brand);
}

function previewText(value: string, brandName: string) {
  return value
    .replaceAll("{{brand}}", brandName)
    .replaceAll("{{title}}", "Certificate of Completion")
    .replaceAll("{{recipient}}", "Recipient full name")
    .replaceAll("{{course}}", "Course or program")
    .replaceAll("{{certificateId}}", "CERT-ORG-2026-000001");
}