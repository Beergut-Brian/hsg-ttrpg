import type { Metadata } from "next";
import BuilderRoot from "../../components/builder/BuilderRoot";
import SiteNav from "../../components/SiteNav";
import MyLinks from "../../components/builder/MyLinks";
import AccountTools from "../../components/builder/AccountTools";

export const metadata: Metadata = { title: "My links | High Sodium Gaming" };

export default function AccountRoute() {
  return (
    <>
      <SiteNav current="builder" />
      <BuilderRoot><MyLinks /><AccountTools /></BuilderRoot>
    </>
  );
}
