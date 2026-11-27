import { formatMoney } from "@/lib/clients/money";
import type { DocumentBlock } from "@/lib/clients/types";

/** The blocks as the client sees them (and as the PDF lays them out). */
export function DocumentBlocks({ blocks }: { blocks: DocumentBlock[] }) {
  if (blocks.length === 0) return <p className="text-sm text-muted-foreground">Nothing written yet.</p>;
  return (
    <div className="flex max-w-prose flex-col gap-4 text-[15px] leading-relaxed">
      {blocks.map((block) => {
        switch (block.type) {
          case "heading":
            return <h2 key={block.id} className="mt-2 text-lg font-semibold tracking-tight">{block.text}</h2>;
          case "paragraph":
            return <p key={block.id} className="whitespace-pre-wrap">{block.text}</p>;
          case "list":
            return (
              <ul key={block.id} className="list-disc pl-5">
                {block.items.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            );
          case "pricing": {
            const total = block.rows.reduce((s, r) => s + r.amount, 0);
            return (
              <div key={block.id} className="overflow-hidden rounded-lg ring-1 ring-edge">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-line">
                    {block.rows.map((row, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2">{row.label}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatMoney(row.amount, block.currency)}</td>
                      </tr>
                    ))}
                    <tr className="bg-fill-subtle font-semibold">
                      <td className="px-3 py-2">Total</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMoney(total, block.currency)}</td>
                    </tr>
                  </tbody>
                </table>
                {block.note ? <p className="px-3 py-2 text-xs text-muted-foreground">{block.note}</p> : null}
              </div>
            );
          }
        }
      })}
    </div>
  );
}
