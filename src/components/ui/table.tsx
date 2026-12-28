import * as React from "react";
import { cn } from "@/lib/utils";
import { TableShell } from "./table-shell";

/**
 * No celular cada linha vira uma ficha compacta (ver `.rtable` em globals.css), com o título da coluna em
 * cima de cada valor — sem rolagem lateral. A partir de `md:` é a tabela normal.
 */
const Table = ({ className, ...props }: React.HTMLAttributes<HTMLTableElement>) => (
  <TableShell className="rtable w-full overflow-x-auto rounded-2xl border">
    <table className={cn("w-full caption-bottom text-sm", className)} {...props} />
  </TableShell>
);

const TableHeader = ({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) => (
  <thead className={cn("bg-[var(--surface-subtle)] [&_tr]:border-b", className)} {...props} />
);

const TableBody = ({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) => (
  <tbody className={cn("[&_tr:last-child]:border-0", className)} {...props} />
);

const TableRow = ({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) => (
  <tr
    className={cn(
      "border-b transition-colors hover:bg-[var(--surface-subtle-hover)]",
      className
    )}
    {...props}
  />
);

const TableHead = ({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) => (
  <th
    className={cn(
      "h-10 px-4 text-left align-middle text-[11px] font-semibold uppercase tracking-[0.08em] text-foreground-muted",
      className
    )}
    {...props}
  />
);

const TableCell = ({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) => (
  <td className={cn("p-4 align-middle", className)} {...props} />
);

export { Table, TableHeader, TableBody, TableRow, TableHead, TableCell };
