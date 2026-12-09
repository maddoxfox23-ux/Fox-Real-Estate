import Link from "next/link";
import { TABLE, TD, TH, THEAD, TR, TableWrap, ROW_LINK } from "@/components/layout/data-table";
import { Badge } from "@/components/ui/badge";

export type PropertySettingsRow = {
  id: string;
  name: string;
  /** Plain-language status, already worded for the screen. */
  status: string;
};

export function PropertySettingsTable({ rows }: { rows: PropertySettingsRow[] }) {
  return (
    <TableWrap>
      <table className={`${TABLE} min-w-[520px]`}>
        <caption className="sr-only">Guest email and cancellation settings for each property</caption>
        <thead className={THEAD}>
          <tr>
            <th scope="col" className={TH}>Property</th>
            <th scope="col" className={TH}>Settings</th>
            <th scope="col" className={`${TH} text-right`}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={TR}>
              <th scope="row" className={`${TD} text-left font-medium`}>
                {row.name}
              </th>
              <td className={TD}>
                <Badge variant="outline">{row.status}</Badge>
              </td>
              <td className={`${TD} text-right`}>
                <Link
                  href={`/properties/${row.id}/guest-settings`}
                  className={ROW_LINK}
                  aria-label={`Edit guest email and cancellation settings for ${row.name}`}
                >
                  Edit
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}
