"use client";

import React, { useState } from "react";
import darkBgLogo from "../assets/logos/darkBgLogo.png";
import { MdLogout } from "react-icons/md";
import { useAuth } from "@/auth/useAuth";
import { signOut } from "@/auth/authN";
import { Role } from "@/types/people/personTypes";
import { Anchor, Button, Image, Text } from "@mantine/core";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import useNotifications from "@/features/notifications/useNotifications";

const navbarLinks: { name: string; href: string; roles: Role[] }[] = [
  { name: "Sessions", href: "/sessions", roles: ["STAFF", "ADMIN"] },
  {
    name: "People",
    href: "/people",
    roles: ["ADMIN"],
  },
];

const Navbar: React.FC = () => {
  const auth = useAuth();
  const role = auth.role;
  const queryClient = useQueryClient();
  const router = useRouter();
  const notifications = useNotifications();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      // Drop cached data so the next person to sign in can't see this user's data
      queryClient.clear();
      router.push("/");
    } catch {
      notifications.error("Failed to sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <nav className="w-full h-full bg-blue-8 pl-32 pr-6 flex items-center justify-between gap-20">
      {/* Logo on the left */}
      <div className="flex-none">
        <Anchor href="/" className="min-h-[50px]">
          <Image
            className="flex-none cursor-pointer"
            src={darkBgLogo.src}
            alt="Camp Starfish Logo"
            width={100.94}
            height={72}
          />
        </Anchor>
      </div>

      {/* Centered Text Container */}
      {auth.token && (
        <div className="flex gap-20 text-white text-[20px] font-bold leading-6 font-lato shrink">
          {navbarLinks
            .filter((item) => role && item.roles.includes(role))
            .map((item, index) => (
              <Anchor key={index} href={item.href} className="cursor-pointer decoration-white">
                <Text className="cursor-pointer font-Lato font-bold text-white">
                  {item.name}
                </Text>
              </Anchor>
            ))}
        </div>
      )}

      {/* Sign out on the right */}
      {auth.token ? (
        <Button
          variant="outline"
          color="white"
          leftSection={<MdLogout />}
          onClick={handleSignOut}
          loading={signingOut}
        >
          SIGN OUT
        </Button>
      ) : <div></div>}
    </nav>
  );
};

export default Navbar;
