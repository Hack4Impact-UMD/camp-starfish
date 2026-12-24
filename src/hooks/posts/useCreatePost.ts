import { setPostDoc } from "@/data/firestore/posts";
import useNotifications from "@/features/notifications/useNotifications";
import { PostFormData, PostFormSchema } from "@/features/posts/postSchemas";
import { uuidv4 } from "@/types/utils/idTypes";
import { useMutation } from "@tanstack/react-query";
import { refreshCollectionQueries } from "@/hooks/utils";

async function createPost(req: PostFormData) {
  const { name, description, requiresAdminSupervision } = PostFormSchema.parse(req);
  await setPostDoc(uuidv4(), {
    name,
    ...(description && { description }),
    requiresAdminSupervision,
  });
}

export default function useCreatePost() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: PostFormData) => createPost(req),
    onSuccess: (_data, _vars, _result, { client }) => {
      success("Post created.");
      return refreshCollectionQueries(client, "posts");
    },
    onError: (err: Error) => {
      error(err.message);
    },
  });
}
