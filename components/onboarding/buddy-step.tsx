"use client";

import { Shuffle } from "lucide-react";
import { MascotStatic } from "@/components/mascot/mascot";
import { Button } from "@/components/ui/button";
import {
  ACTIVE_EYE_STYLES,
  ACTIVE_SHAPES,
  EYE_STYLES,
  PALETTES,
  PALETTE_IDS,
  SHAPES,
  randomAvatar,
  type AvatarConfig,
} from "@/lib/mascot";
import { cn } from "@/lib/utils";

// Onboarding: the basics of a buddy. Colour, shape and eyes, with a preview
// and Shuffle. Hats and the rest are earned later and live in Settings.

function Choice({
  selected,
  label,
  onSelect,
  children,
}: {
  selected: boolean;
  label: string;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      onClick={onSelect}
      className={cn(
        "flex size-12 shrink-0 items-center justify-center rounded-xl border outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
        selected ? "border-primary bg-primary/10" : "border-transparent bg-fill-hover hover:bg-fill-active",
      )}
    >
      {children}
    </button>
  );
}

export function BuddyStep({
  avatar,
  onChange,
}: {
  avatar: AvatarConfig;
  onChange: (next: AvatarConfig) => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4 rounded-xl bg-fill-subtle p-4">
        <MascotStatic avatar={avatar} size={96} />
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            This is your buddy. It shows next to your name everywhere, and reacts to your day.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            // Keep anything they are already wearing; only the basics change.
            onClick={() => onChange({ ...randomAvatar(), accessories: avatar.accessories })}
          >
            <Shuffle className="size-3.5" />
            Shuffle
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Colour</p>
        <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-2">
          {PALETTE_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={avatar.palette === id}
              aria-label={PALETTES[id].label}
              title={PALETTES[id].label}
              onClick={() => onChange({ ...avatar, palette: id })}
              className={cn(
                "size-8 rounded-full outline-none ring-offset-2 ring-offset-card transition-shadow focus-visible:ring-3 focus-visible:ring-ring/50",
                avatar.palette === id && "ring-2 ring-foreground",
              )}
              style={{ backgroundColor: PALETTES[id].mid }}
            />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Shape</p>
        <div role="radiogroup" aria-label="Shape" className="flex flex-wrap gap-2">
          {ACTIVE_SHAPES.map((id) => (
            <Choice
              key={id}
              selected={avatar.shape === id}
              label={SHAPES[id].label}
              onSelect={() => onChange({ ...avatar, shape: id })}
            >
              <MascotStatic avatar={{ ...avatar, shape: id, accessories: {} }} size={34} />
            </Choice>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Eyes</p>
        <div role="radiogroup" aria-label="Eyes" className="flex flex-wrap gap-2">
          {ACTIVE_EYE_STYLES.map((id) => (
            <Choice
              key={id}
              selected={avatar.eyes.style === id}
              label={EYE_STYLES[id].label}
              onSelect={() => onChange({ ...avatar, eyes: { ...avatar.eyes, style: id } })}
            >
              <MascotStatic
                avatar={{ ...avatar, eyes: { ...avatar.eyes, style: id }, accessories: {} }}
                size={34}
              />
            </Choice>
          ))}
        </div>
      </div>
    </div>
  );
}
