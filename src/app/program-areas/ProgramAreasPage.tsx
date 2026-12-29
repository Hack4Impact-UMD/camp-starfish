"use client";

import PageContainer from "@/components/PageContainer";
import PostsSection from "@/features/posts/components/PostsSection";
import ProgramAreasSection from "@/features/programAreas/components/ProgramAreasSection";
import { Title } from "@mantine/core";

export default function ProgramAreasPage() {
  return (
    <PageContainer>
      <Title order={1}>Program Areas &amp; Posts</Title>
      <ProgramAreasSection />
      <PostsSection />
    </PageContainer>
  );
}
