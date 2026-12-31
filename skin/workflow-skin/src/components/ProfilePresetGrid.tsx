import { Pencil, Star } from "lucide-react";
import type { ProfileRecord } from "../api/types";
import type { Combo } from "../lib/combos";
import type { DrinkWorkflow } from "../lib/drinkWorkflows";
import type { PresetSlot } from "../state/skinSettings";

function profileTitle(profile: ProfileRecord | undefined): string {
  return profile?.profile.title?.trim() || "Choose profile";
}

export function ProfilePresetGrid({
  slots,
  profiles,
  drinkWorkflows = [],
  combos = [],
  selectedProfileId,
  selectedDrinkWorkflowId,
  selectedComboId,
  startupPresetIndex,
  startupPresetSaving = false,
  onToggleStartupPreset,
  onApply,
  onSelectDrinkWorkflow = () => undefined,
  onSelectCombo,
  onEditSlot,
  editing = true
}: {
  slots: PresetSlot[];
  profiles: ProfileRecord[];
  drinkWorkflows?: DrinkWorkflow[];
  combos?: Combo[];
  selectedProfileId?: string;
  selectedDrinkWorkflowId?: string;
  selectedComboId?: string;
  startupPresetIndex?: number;
  startupPresetSaving?: boolean;
  onToggleStartupPreset?: (index: number) => void;
  onApply: (profile: ProfileRecord) => void;
  onSelectDrinkWorkflow?: (workflow: DrinkWorkflow) => void;
  onSelectCombo?: (combo: Combo) => void;
  onEditSlot: (index: number) => void;
  editing?: boolean;
}) {
  return (
    <div className="preset-grid">
      {slots.map((slot, index) => {
        const profile = profiles.find((item) => item.id === slot.profileId);
        const drinkWorkflow = drinkWorkflows.find((item) => item.id === slot.drinkWorkflowId);
        const combo = combos.find((item) => item.id === slot.comboId);
        const title = combo?.name ?? drinkWorkflow?.name ?? profileTitle(profile);
        const isSelected = combo ? selectedComboId === combo.id : drinkWorkflow
          ? selectedDrinkWorkflowId === drinkWorkflow.id
          : Boolean(profile && selectedProfileId && slot.profileId === selectedProfileId && !selectedDrinkWorkflowId && !selectedComboId);
        const enabled = Boolean(profile || drinkWorkflow || combo);
        const starred = startupPresetIndex === index;
        const showStar = enabled && Boolean(onToggleStartupPreset);
        return (
          <div className={["preset-button", drinkWorkflow ? "workflow-preset" : "", isSelected ? "selected" : "",
            showStar || editing ? "has-preset-actions" : "", showStar && editing ? "has-two-preset-actions" : ""].filter(Boolean).join(" ")} key={`${slot.label}-${index}`}>
            <button
              type="button"
              aria-label={!enabled && !editing ? `Edit ${slot.label}` : `${slot.label} ${title}`}
              aria-current={isSelected ? "true" : undefined}
              disabled={!enabled && editing}
              onClick={() => {
                if (combo && onSelectCombo) onSelectCombo(combo);
                else if (drinkWorkflow) onSelectDrinkWorkflow(drinkWorkflow);
                else if (profile) onApply(profile);
                else onEditSlot(index);
              }}
            >
              <span>{slot.label}</span>
              <strong>{title}</strong>
              {drinkWorkflow && <small>Work Flow</small>}
              {combo && <small>Combo</small>}
            </button>
            {(showStar || editing) && <div className="preset-actions">
              {showStar && <button type="button" className="preset-star" aria-label={`Star ${slot.label} for startup`}
                title={starred ? "Remove startup preset" : "Use this preset at startup"} aria-pressed={starred}
                disabled={startupPresetSaving} onClick={() => onToggleStartupPreset?.(index)}>
                <Star size={19} fill={starred ? "currentColor" : "none"} aria-hidden="true" />
              </button>}
              {editing && <button type="button" className="preset-edit-button" aria-label={`Edit ${slot.label}`} onClick={() => onEditSlot(index)}>
                <Pencil size={18} aria-hidden="true" />
              </button>}
            </div>}
          </div>
        );
      })}
    </div>
  );
}
