"use client";

import { useAuth } from "@/features/auth/useAuth";
import GalleryCardOne from "../components/GalleryCardOne";

export default function CounselorHomePage() {
  const auth = useAuth();
  return (
    <div className="p-10 lg:p-20 font-lato text-[20px] font-normal leading-normal text-primary-300 bg-white">
      {/* Welcome Section */}
      <div className="mb-[100px]">
        <h1 className="text-[65px] lg:text-[80px] font-semibold font-newSpirit">
          Welcome, {auth.user?.displayName}!
        </h1>
      </div>

      <div className="flex flex-wrap justify-center items-center gap-[84px]">
        <GalleryCardOne
          title="SESSIONS"
          href="/sessions"
          description="Use the activity scheduler to organize campers and staff"
        />
        <GalleryCardOne
          title="PEOPLE"
          href="/people"
          description="Create and manage person profiles"
        />
      </div>
    </div>
  );
}
