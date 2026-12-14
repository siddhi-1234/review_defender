/* A generic table. You give it the columns, the rows and a way to get 
each row's unique id, and it scrolls sideways inside its own box.
Why we need it: Reviews, requests and customers are all lists. 
One table component avoids repeating the same code and 
keeps phone layouts from breaking. */


import type { ReactNode } from 'react';

// Describes one column: its heading text, and how to draw that column's cell for any row.
export interface Column<T> {
    header: string;
    cell: (row: T) => ReactNode;
}

// Generic table. T is the type of one row (a review, a customer...), so one table works for every list.
// Example: <DataTable columns={[{ header: 'Name', cell: (c) => c.name }]} rows={customers} rowKey={(c) => c.id} />
// The table scrolls sideways inside its own box, so the page itself never overflows on phones.
export function DataTable<T>({
    columns, // the list of columns
    rows, // the data: one item per table row
    rowKey, // returns a unique id for a row, so React can track the rows efficiently
}: {
    columns: Column<T>[];
    rows: T[];
    rowKey: (row: T) => string;
}) {
    return (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[32rem] text-left text-sm">
                <thead className="border-b border-line bg-paper text-ink-soft">
                    <tr>
                        {/* One heading cell for each column. */}
                        {columns.map((c) => (
                            <th key={c.header} scope="col" className="px-4 py-2.5 font-medium">
                                {c.header}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {/* One table row for each data item, with one cell per column. */}
                    {rows.map((row) => (
                        <tr key={rowKey(row)} className="border-b border-line last:border-0">
                            {columns.map((c) => (
                                <td key={c.header} className="px-4 py-3">
                                    {c.cell(row)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}