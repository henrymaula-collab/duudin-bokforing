import {
  RiDashboardLine,
  RiInbox2Line,
  RiFileList3Line,
  RiBillLine,
  RiBarChartBoxLine,
  RiPercentLine,
  RiListCheck2,
  RiSettings3Line,
  RiArchive2Line,
  type RemixiconComponentType,
} from "@remixicon/react";

export interface NavItem {
  href: string;
  label: string;
  Icon: RemixiconComponentType;
  section: "Arbeta" | "Uppsättning";
}

export const NAV: NavItem[] = [
  { href: "/", label: "Översikt", Icon: RiDashboardLine, section: "Arbeta" },
  { href: "/kvitton", label: "Kvitton", Icon: RiInbox2Line, section: "Arbeta" },
  { href: "/verifikat", label: "Verifikat", Icon: RiFileList3Line, section: "Arbeta" },
  { href: "/fakturor", label: "Fakturor", Icon: RiBillLine, section: "Arbeta" },
  { href: "/rapporter", label: "Rapporter", Icon: RiBarChartBoxLine, section: "Arbeta" },
  { href: "/moms", label: "Moms (ALV)", Icon: RiPercentLine, section: "Arbeta" },
  { href: "/arkiv", label: "Arkiv", Icon: RiArchive2Line, section: "Uppsättning" },
  { href: "/kontoplan", label: "Kontoplan", Icon: RiListCheck2, section: "Uppsättning" },
  { href: "/installningar", label: "Inställningar", Icon: RiSettings3Line, section: "Uppsättning" },
];
