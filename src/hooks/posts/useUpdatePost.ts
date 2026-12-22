import { updatePostDoc } from "@/data/firestore/posts";
import useNotifications from "@/features/notifications/useNotifications";
import { PostFormData, PostFormSchema } from "@/features/posts/postSchemas";
import { useMutation } from "@tanstack/react-query";
import { deleteField } from "firebase/firestore";
import { refreshCollectionQueries } from "../utils";

interface UpdatePostRequest extends PostFormData {
  id: string;
}

async function updatePost(req: UpdatePostRequest) {
  const { name, description, requiresAdminSupervision } = PostFormSchema.parse(req);
  await updatePostDoc(req.id, {
    name,
    description: description || deleteField(),
    requiresAdminSupervision,
  });
}

export default function useUpdatePost() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: UpdatePostRequest) => updatePost(req),
    onSuccess: (_data, _vars, _result, { client }) => {
      success("Post updated.");
      return refreshCollectionQueries(client, "posts");
    },
    onError: (err: Error) => {
      error(err.message);
    },
  });
}
