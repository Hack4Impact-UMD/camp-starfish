"use client";

import React from "react";
import darkBgLogo from "../assets/logos/darkBgLogo.png";
import { MdLogout } from "react-icons/md";
import { useAuth } from "@/features/auth/useAuth";
import useSignOut from "@/features/auth/hooks/useSignOut";
import { Role } from "@/types/people/personTypes";
import { ActionIcon, Anchor, Image, Text, Tooltip } from "@mantine/core";

const navbarLinks: { name: string; href: string; roles: Role[] }[] = [
  { name: "Sessions", href: "/sessions", roles: ["STAFF", "ADMIN"] },
  {
    name: "People",
    href: "/people",
    roles: ["ADMIN"],
  },
  {
    name: "Areas & Posts",
    href: "/program-areas",
    roles: ["ADMIN"],
  },
];

export default function Navbar() {
  const auth = useAuth();
  const role = auth.role;

  const signOutMutation = useSignOut();

  return (
    <nav className="w-full h-full bg-blue-8 pl-32 pr-6 flex items-center justify-between gap-20 py-xs">
      <Anchor href="/" className="min-h-12.5 flex-none">
        <Image
          className="flex-none cursor-pointer"
          src={darkBgLogo.src}
          alt="Camp Starfish Logo"
          width={101}
          height={72}
          w={101}
          h={72}
          fit="contain"
        />
      </Anchor>

      {auth.token && (
        <div className="flex gap-20 text-white text-[20px] font-bold leading-6 font-lato shrink">
          {navbarLinks
            .filter((item) => role && item.roles.includes(role))
            .map((item, index) => (
              <Anchor
                key={index}
                href={item.href}
                className="cursor-pointer decoration-white"
              >
                <Text className="cursor-pointer font-Lato font-bold text-white">
                  {item.name}
                </Text>
              </Anchor>
            ))}
        </div>
      )}

      {auth.token ? (
        <Tooltip label="Sign Out">
          <ActionIcon
            variant="outline"
            color="white"
            onClick={() => signOutMutation.mutate()}
            loading={signOutMutation.isPending}
            aria-label="Sign Out"
          >
            <MdLogout size={25} className="text-white" />
          </ActionIcon>
        </Tooltip>
      ) : (
        <div></div>
      )}
    </nav>
  );
};