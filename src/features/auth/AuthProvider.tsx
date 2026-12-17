"use client";
import { onAuthStateChanged, User, IdTokenResult } from "firebase/auth";
import React, { JSX, createContext, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { auth } from "@/config/firebase";
import LoadingPage from "@/app/loading";
import { Role } from "@/types/people/personTypes";

export interface AuthContextType {
  user: User | null;
  token: IdTokenResult | null;
  role: Role | null;
  loading: boolean;
}

export const AuthContext = createContext<AuthContextType>(null!);

export default function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}): JSX.Element {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<IdTokenResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const queryClient = useQueryClient();
  // undefined until the first auth state is known, so the initial sign-in doesn't count as a change of user
  const currentUid = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (newUser) => {
      const newUid = newUser?.uid ?? null;
      // Drop cached data when the user changes (including signing out) so the next user can't see the previous user's data
      if (currentUid.current !== undefined && currentUid.current !== newUid) {
        // Cancel first so in-flight fetches for the previous user can't repopulate the cleared cache
        void queryClient.cancelQueries();
        queryClient.clear();
      }
      currentUid.current = newUid;
      setLoading(true);
      if (newUser) {
        const newToken = await newUser.getIdTokenResult();
        // The user changed again (e.g. signed out) while the token loaded; that newer event sets the state instead
        if (currentUid.current !== newUid) return;
        setUser(newUser);
        setToken(newToken);
      } else {
        setUser(null);
        setToken(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [queryClient]);

  if (loading) {
    return <LoadingPage />;
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, role: token?.claims.role as Role | null }}>
      {children}
    </AuthContext.Provider>
  );
}
