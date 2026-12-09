"use client";

import GoogleIcon from "@/assets/icons/Google.svg";
import MicrosoftIcon from "@/assets/icons/Microsoft.svg";
import BackgroundPattern from "@/components/BackgroundPattern";
import useSignInWithGoogle from "@/features/auth/hooks/useSignInWithGoogle";
import useSignInWithMicrosoft from "@/features/auth/hooks/useSignInWithMicrosoft";
import {
  Anchor,
  Button,
  Image,
  Input,
  Text,
  Title,
} from "@mantine/core";
import { MdError } from "react-icons/md";

export default function LoginPage() {
  const signInWithGoogleMutation = useSignInWithGoogle();
  const signInWithMicrosoftMutation = useSignInWithMicrosoft();

  return (
    <div className="relative min-h-full w-full flex items-center justify-center bg-primary-300 overflow-hidden">
      <BackgroundPattern fill="#FFFFFF" opacity={0.07} />
      <div className="bg-[#F1F1F1] m-5 py-8 px-5 rounded-2xl w-5/6 max-w-100 min-h-75 flex flex-col items-center text-center shadow-lg gap-md z-1">
        <Title order={1} classNames={{ root: "uppercase" }}>
          Welcome
        </Title>
        <Text classNames={{ root: "text-neutral" }}>
          Sign in with your CampMinder email
        </Text>
        <div className="flex flex-col gap-xs">
          <Button
            color="neutral"
            variant="white"
            classNames={{ root: "shadow-[0_4px_4px_-1px_rgba(0,0,0,0.2)]" }}
            leftSection={
              <Image
                src={GoogleIcon.src}
                alt="Google Logo"
                width={1}
                height={1}
              />
            }
            onClick={() => signInWithGoogleMutation.mutate()}
            loading={signInWithGoogleMutation.isPending}
          >
            Sign in with Google
          </Button>
          {signInWithGoogleMutation.error && (
            <Input.Error
              size="md"
              classNames={{
                error: "flex flex-row items-center text-error gap-xs",
              }}
            >
              <MdError className="text-error" size={24} />
              {signInWithGoogleMutation.error?.message}
            </Input.Error>
          )}
        </div>
        <div className="flex flex-col gap-xs">
          <Button
            color="neutral"
            variant="white"
            classNames={{ root: "shadow-[0_4px_4px_-1px_rgba(0,0,0,0.2)]" }}
            leftSection={
              <Image
                src={MicrosoftIcon.src}
                alt="Microsoft Logo"
                width={1}
                height={1}
              />
            }
            onClick={() => signInWithMicrosoftMutation.mutate()}
            loading={signInWithMicrosoftMutation.isPending}
          >
            Sign in with Microsoft
          </Button>
          {signInWithMicrosoftMutation.error && (
            <Input.Error
              size="md"
              classNames={{
                error: "flex flex-row items-center text-error gap-xs",
              }}
            >
              <MdError className="text-error" size={24} />
              {signInWithMicrosoftMutation.error?.message}
            </Input.Error>
          )}
        </div>
        <Text classNames={{ root: "text-neutral" }}>
          {"Haven't registered yet? Go to "}
          <Anchor
            href="https://starfish.campintouch.com/ui/forms/application/camper/App"
            target="_blank"
            underline="always"
          >
            CampMinder
          </Anchor>
        </Text>
      </div>
    </div>
  );
}
