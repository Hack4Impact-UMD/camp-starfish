"use client";

import SectionPage from "@/components/SectionPage";
import { Params } from "next/dist/server/request/params";
import { useParams } from "next/navigation";

interface SectionRouteParams extends Params {
  sessionId: string;
  sectionId: string;
}

interface SectionRouteProps {
  children: React.ReactNode;
}

export default function SectionLayout(props: SectionRouteProps) {
  const { children } = props;

  const params = useParams<SectionRouteParams>();
  const { sessionId, sectionId } = params;

  return (
    <SectionPage sessionId={sessionId} sectionId={sectionId}>
      {children}
    </SectionPage>
  );
}
