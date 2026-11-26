import { useState } from "react";
import { CATEGORY_LABEL, describeCondition } from "../domain/segments";
import { LIFECYCLE_LABEL } from "../domain/stats";
import type { Lifecycle, ProductCategory, SegmentCondition, SegmentRule } from "../domain/types";
import { Button, inputCls } from "./ui";

const FIELDS: { field: SegmentCondition["field"]; label: string }[] = [
  { field: "dias_sem_compra", label: "Dias sem comprar" },
  { field: "total_compras", label: "Número de compras" },
  { field: "gasto_total", label: "Gasto total (R$)" },
  { field: "ticket_medio", label: "Ticket médio (R$)" },
  { field: "categoria_preferida", label: "Categoria preferida" },
  { field: "ciclo_de_vida", label: "Ciclo de vida" },
  { field: "rfm_valor", label: "Clientes de maior valor" },
  { field: "tag", label: "Tag" },
];

function defaultFor(field: SegmentCondition["field"]): SegmentCondition {
  switch (field) {
    case "dias_sem_compra": return { field, op: "gte", value: 30 };
    case "total_compras": return { field, op: "gte", value: 2 };
    case "gasto_total": return { field, op: "gte", value: 500 };
    case "ticket_medio": return { field, op: "gte", value: 150 };
    case "categoria_preferida": return { field, op: "in", value: ["frango"] };
    case "ciclo_de_vida": return { field, op: "in", value: ["em_risco"] };
    case "rfm_valor": return { field, op: "gte", value: 4 };
    case "tag": return { field, op: "has", value: "assinante" };
    case "todos": return { field, op: "all", value: true };
  }
}

export function RuleEditor({ rule, onChange }: { rule: SegmentRule; onChange: (r: SegmentRule) => void }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const set = (i: number, c: SegmentCondition) => onChange({ ...rule, conditions: rule.conditions.map((x, j) => (j === i ? c : x)) });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {rule.conditions.map((c, i) => (
          <span key={i} className="inline-flex items-center rounded-full border border-line bg-card text-[12.5px]">
            <button className="py-1 pl-3 pr-1.5 hover:underline" onClick={() => setEditing(editing === i ? null : i)}>{describeCondition(c)}</button>
            <button className="px-2 py-1 text-ink/40 hover:text-ink" aria-label={`Remover critério ${describeCondition(c)}`} onClick={() => onChange({ ...rule, conditions: rule.conditions.filter((_, j) => j !== i) })}>×</button>
          </span>
        ))}
        {rule.conditions.length > 1 && (
          <button className="rounded-full px-2 py-1 text-[12px] text-ink/50 hover:bg-soft" onClick={() => onChange({ ...rule, match: rule.match === "all" ? "any" : "all" })}>
            {rule.match === "all" ? "todos os critérios" : "qualquer critério"} ↺
          </button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setAdding(!adding)}>+ critério</Button>
      </div>
      {adding && (
        <div className="flex flex-wrap gap-1.5 rounded-md bg-soft p-2">
          {FIELDS.map((f) => (
            <button key={f.field} className="rounded-full bg-card px-2.5 py-1 text-[12.5px] hover:bg-ink hover:text-paper" onClick={() => { onChange({ ...rule, conditions: [...rule.conditions, defaultFor(f.field)] }); setAdding(false); setEditing(rule.conditions.length); }}>
              {f.label}
            </button>
          ))}
        </div>
      )}
      {editing !== null && rule.conditions[editing] && <ConditionForm cond={rule.conditions[editing]} onChange={(c) => set(editing, c)} />}
    </div>
  );
}

function ConditionForm({ cond, onChange }: { cond: SegmentCondition; onChange: (c: SegmentCondition) => void }) {
  const numeric = cond.field === "dias_sem_compra" || cond.field === "total_compras" || cond.field === "gasto_total" || cond.field === "ticket_medio";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md bg-soft p-2.5 text-[13px]">
      <span className="font-medium">{FIELDS.find((f) => f.field === cond.field)?.label}</span>
      {numeric && (
        <>
          <select className={inputCls + " !h-8 !w-auto"} value={cond.op} onChange={(e) => onChange({ ...cond, op: e.target.value } as SegmentCondition)} aria-label="Operador">
            <option value="gte">no mínimo</option>
            <option value="lte">no máximo</option>
            {cond.field === "total_compras" && <option value="eq">exatamente</option>}
          </select>
          <input type="number" min={0} className={inputCls + " !h-8 !w-24"} value={cond.value as number} onChange={(e) => onChange({ ...cond, value: Math.max(0, Number(e.target.value)) } as SegmentCondition)} aria-label="Valor" />
        </>
      )}
      {cond.field === "categoria_preferida" &&
        (Object.keys(CATEGORY_LABEL) as ProductCategory[]).map((k) => (
          <label key={k} className="flex items-center gap-1">
            <input type="checkbox" checked={cond.value.includes(k)} onChange={(e) => onChange({ ...cond, value: e.target.checked ? [...cond.value, k] : cond.value.filter((v) => v !== k) })} />
            {CATEGORY_LABEL[k]}
          </label>
        ))}
      {cond.field === "ciclo_de_vida" &&
        (Object.keys(LIFECYCLE_LABEL) as Lifecycle[]).map((k) => (
          <label key={k} className="flex items-center gap-1">
            <input type="checkbox" checked={cond.value.includes(k)} onChange={(e) => onChange({ ...cond, value: e.target.checked ? [...cond.value, k] : cond.value.filter((v) => v !== k) })} />
            {LIFECYCLE_LABEL[k]}
          </label>
        ))}
      {cond.field === "rfm_valor" && (
        <select className={inputCls + " !h-8 !w-auto"} value={cond.value} onChange={(e) => onChange({ ...cond, value: Number(e.target.value) })} aria-label="Faixa de valor">
          <option value={5}>Top 20% em gasto</option>
          <option value={4}>Top 40% em gasto</option>
          <option value={3}>Top 60% em gasto</option>
        </select>
      )}
      {cond.field === "tag" && (
        <>
          <select className={inputCls + " !h-8 !w-auto"} value={cond.op} onChange={(e) => onChange({ ...cond, op: e.target.value as "has" | "not_has" })} aria-label="Operador">
            <option value="has">com a tag</option>
            <option value="not_has">sem a tag</option>
          </select>
          <input className={inputCls + " !h-8 !w-36"} value={cond.value} onChange={(e) => onChange({ ...cond, value: e.target.value.toLowerCase() })} aria-label="Tag" />
        </>
      )}
    </div>
  );
}
