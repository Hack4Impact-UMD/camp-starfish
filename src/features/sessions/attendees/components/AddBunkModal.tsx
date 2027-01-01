import { Button, NumberInput } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useRef, useState } from "react";
import useCreateBunk from "@/hooks/bunks/useCreateBunk";
import { CreateBunkRequestSchema } from "@/hooks/bunks/types";
import { Bunk } from "@/types/sessions/sessionTypes";

const ADD_BUNK_MODAL_ID = "add-bunk";

interface AddBunkModalProps {
  sessionId: string;
  bunks: Bunk[];
}

function AddBunkModal(props: AddBunkModalProps) {
  const { sessionId, bunks } = props;
  const [bunkNum, setBunkNum] = useState<number | string>(
    Math.max(0, ...bunks.map((bunk) => bunk.bunkNum)) + 1,
  );
  const createBunkMutation = useCreateBunk();
  // A second click can come before isPending disables the button
  const isSubmitted = useRef(false);

  const request = CreateBunkRequestSchema.safeParse({ sessionId, bunkNum });
  const isTaken = bunks.some((bunk) => bunk.bunkNum === bunkNum);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!request.success || isTaken || isSubmitted.current) return;
    isSubmitted.current = true;
    createBunkMutation.mutate(request.data, {
      onSuccess: () => modals.close(ADD_BUNK_MODAL_ID),
      onError: () => {
        isSubmitted.current = false;
      },
    });
  };

  return (
    <form className="flex flex-col gap-md" onSubmit={handleSubmit}>
      <NumberInput
        label="Bunk Number"
        value={bunkNum}
        onChange={setBunkNum}
        min={1}
        allowDecimal={false}
        error={isTaken && `Bunk ${bunkNum} is already in this session.`}
        data-autofocus
      />
      <Button
        type="submit"
        color="green"
        disabled={!request.success || isTaken}
        loading={createBunkMutation.isPending}
      >
        Add
      </Button>
    </form>
  );
}

export default function openAddBunkModal(props: AddBunkModalProps) {
  modals.open({
    modalId: ADD_BUNK_MODAL_ID,
    title: "Add Bunk",
    children: <AddBunkModal {...props} />,
    classNames: {
      body: "p-sm",
    },
  });
}
