"use client";

import LoadingAnimation from "@/components/LoadingAnimation";
import openConfirmationModal from "@/components/modals/ConfirmationModal";
import openPostModal from "@/features/posts/components/PostModal";
import useDeletePost from "@/hooks/posts/useDeletePost";
import usePostList from "@/hooks/posts/usePostList";
import { Post } from "@/types/sessions/sessionTypes";
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Paper,
  Table,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { MdAdd, MdDelete, MdEdit } from "react-icons/md";

export default function PostsSection() {
  const postsQuery = usePostList();
  return (
    <Paper withBorder radius="lg" shadow="xs" p="lg">
      <div className="flex flex-col gap-md">
        <Group justify="space-between">
          <Title order={2}>Freeplay Posts</Title>
          <Button
            color="green"
            rightSection={<MdAdd size={20} />}
            onClick={() => openPostModal()}
          >
            Create Post
          </Button>
        </Group>
        {postsQuery.status === "pending" && (
          <div className="w-1/4 self-center">
            <LoadingAnimation />
          </div>
        )}
        {postsQuery.status === "error" && (
          <Alert color="error" title="Posts couldn't be loaded">
            <Button
              color="error"
              onClick={() => postsQuery.refetch()}
              loading={postsQuery.isFetching}
            >
              Try again
            </Button>
          </Alert>
        )}
        {postsQuery.status === "success" && (
          <PostsTable posts={postsQuery.data} />
        )}
      </div>
    </Paper>
  );
}

function PostsTable({ posts }: { posts: Post[] }) {
  const deleteMutation = useDeletePost();
  const sortedPosts = [...posts].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));

  const confirmDelete = (post: Post) =>
    openConfirmationModal({
      title: `Delete ${post.name}?`,
      message:
        "This cannot be undone. Freeplays already generated with this post keep its assignments but can no longer show its name. New freeplays won't include it.",
      onConfirm: () => deleteMutation.mutate({ id: post.id }),
    });

  return (
    <Table.ScrollContainer minWidth={600}>
      <Table highlightOnHover withTableBorder verticalSpacing="sm">
        <Table.Thead className="bg-gray-1">
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>Description</Table.Th>
            <Table.Th>Admin Supervision</Table.Th>
            <Table.Th>Actions</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {sortedPosts.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={4} className="text-center">
                <Text c="dimmed">No posts yet.</Text>
              </Table.Td>
            </Table.Tr>
          )}
          {sortedPosts.map((post) => (
            <Table.Tr key={post.id}>
              <Table.Td>{post.name}</Table.Td>
              <Table.Td>{post.description || "—"}</Table.Td>
              <Table.Td>
                {post.requiresAdminSupervision ? "Required" : "Not required"}
              </Table.Td>
              <Table.Td>
                <Group gap="xs" wrap="nowrap">
                  <Tooltip label="Edit">
                    <ActionIcon
                      aria-label={`Edit ${post.name}`}
                      onClick={() => openPostModal({ post })}
                    >
                      <MdEdit size={20} />
                    </ActionIcon>
                  </Tooltip>
                  <Tooltip label="Delete">
                    <ActionIcon
                      color="error"
                      aria-label={`Delete ${post.name}`}
                      onClick={() => confirmDelete(post)}
                      loading={
                        deleteMutation.isPending &&
                        deleteMutation.variables.id === post.id
                      }
                    >
                      <MdDelete size={20} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}
