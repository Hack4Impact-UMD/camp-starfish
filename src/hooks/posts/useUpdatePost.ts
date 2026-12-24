import { updatePostDoc } from "@/data/firestore/posts";
import useNotifications from "@/features/notifications/useNotifications";
import { PostFormData, PostFormSchema } from "@/features/posts/postSchemas";
import { Post } from "@/types/sessions/sessionTypes";
import { useMutation } from "@tanstack/react-query";
import { deleteField } from "firebase/firestore";
import { refreshCollectionQueries } from "@/hooks/utils";

interface UpdatePostRequest extends PostFormData {
  /** The post as it was when the form opened. Only fields that differ from it are saved, to keep other admins' changes. */
  original: Post;
}

async function updatePost(req: UpdatePostRequest) {
  const { original } = req;
  const { name, description, requiresAdminSupervision } = PostFormSchema.parse(req);
  await updatePostDoc(original.id, {
    // Saved values are trimmed like the form's, or stray spaces would count as an edit
    name: name !== original.name.trim() ? name : undefined,
    description: description !== (original.description ?? "").trim() ? description || deleteField() : undefined,
    requiresAdminSupervision: requiresAdminSupervision !== original.requiresAdminSupervision ? requiresAdminSupervision : undefined,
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
