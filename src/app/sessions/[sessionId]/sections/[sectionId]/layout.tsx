"use client";

import SectionLayout from "@/components/SectionLayout";
import { Params } from "next/dist/server/request/params";
import { useParams } from "next/navigation";

interface SectionRouteParams extends Params {
  sessionId: string;
  sectionId: string;
}

interface SectionRouteProps {
  children: React.ReactNode;
}

export default function SectionLayoutRoute(props: SectionRouteProps) {
  const { children } = props;

  const params = useParams<SectionRouteParams>();
  const { sessionId, sectionId } = params;

  return (
    <SectionLayout sessionId={sessionId} sectionId={sectionId}>
      {children}
    </SectionLayout>
  );
}
