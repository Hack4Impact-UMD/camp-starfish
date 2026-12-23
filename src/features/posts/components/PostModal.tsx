import useCreatePost from "@/hooks/posts/useCreatePost";
import useUpdatePost from "@/hooks/posts/useUpdatePost";
import { PostFormData, PostFormSchema } from "@/features/posts/postSchemas";
import { Post } from "@/types/sessions/sessionTypes";
import { Button, Checkbox, Textarea, TextInput } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useForm } from "@tanstack/react-form";

const POST_MODAL_ID = "post-modal";

interface PostModalProps {
  /** The post to edit. Leave out to create a new one. */
  post?: Post;
}

function PostModal({ post }: PostModalProps) {
  const createPostMutation = useCreatePost();
  const updatePostMutation = useUpdatePost();

  const defaultValues: PostFormData = {
    name: post?.name ?? "",
    description: post?.description ?? "",
    requiresAdminSupervision: post?.requiresAdminSupervision ?? false,
  };
  const form = useForm({
    defaultValues,
    validators: { onSubmit: PostFormSchema },
    onSubmit: ({ value }) => {
      const options = { onSuccess: () => modals.close(POST_MODAL_ID) };
      if (post) {
        updatePostMutation.mutate({ original: post, ...value }, options);
      } else {
        createPostMutation.mutate(value, options);
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-sm"
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
    >
      <form.Field name="name">
        {(field) => (
          <TextInput
            name={field.name}
            label="Name"
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            error={field.state.meta.errors.map((err) => err?.message).join(", ")}
            withAsterisk
            aria-required
          />
        )}
      </form.Field>
      <form.Field name="description">
        {(field) => (
          <Textarea
            name={field.name}
            label="Description"
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            error={field.state.meta.errors.map((err) => err?.message).join(", ")}
          />
        )}
      </form.Field>
      <form.Field name="requiresAdminSupervision">
        {(field) => (
          <Checkbox
            name={field.name}
            label="Requires admin supervision"
            description="Only admins are assigned to this post when a freeplay is generated."
            checked={field.state.value}
            onChange={(e) => field.handleChange(e.currentTarget.checked)}
            onBlur={field.handleBlur}
          />
        )}
      </form.Field>
      <Button
        type="submit"
        color="green"
        loading={createPostMutation.isPending || updatePostMutation.isPending}
      >
        {post ? "Save" : "Create"}
      </Button>
    </form>
  );
}

export default function openPostModal(props: PostModalProps = {}) {
  modals.open({
    modalId: POST_MODAL_ID,
    title: props.post ? "Edit Post" : "Create Post",
    children: <PostModal {...props} />,
  });
}
