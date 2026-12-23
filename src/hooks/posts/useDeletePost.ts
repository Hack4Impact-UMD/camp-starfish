import { deletePostDoc } from "@/data/firestore/posts";
import useNotifications from "@/features/notifications/useNotifications";
import { useMutation } from "@tanstack/react-query";
import { refreshCollectionQueries } from "@/hooks/utils";

interface DeletePostRequest {
  id: string;
}

export default function useDeletePost() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: DeletePostRequest) => deletePostDoc(req.id),
    onSuccess: (_data, _vars, _result, { client }) => {
      success("Post deleted.");
      return refreshCollectionQueries(client, "posts");
    },
    onError: (err: Error) => {
      error(err.message);
    },
  });
}
