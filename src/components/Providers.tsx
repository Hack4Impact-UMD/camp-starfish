"use client";

import AuthProvider from "@/features/auth/AuthProvider";
import { queryClient } from "@/config/query";
import theme from "@/styles/theme";
import { MantineProvider } from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { Notifications } from "@mantine/notifications";
import { QueryClientProvider } from "@tanstack/react-query";
import React from "react";

interface ProvidersProps {
  children: React.ReactNode | React.ReactNode[];
}

export default function Providers(props: ProvidersProps) {
  const { children } = props;
  return (
    <QueryClientProvider client={queryClient}>
      <MantineProvider theme={theme}>
        <Notifications />
        <AuthProvider>
          <ModalsProvider>{children}</ModalsProvider>
        </AuthProvider>
      </MantineProvider>
    </QueryClientProvider>
  );
}
