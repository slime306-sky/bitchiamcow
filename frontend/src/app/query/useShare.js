import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  clearGroup,
  createGroup,
  deleteGroup,
  getChatMessages,
  getShareState,
  inviteFriend,
  removeChatMessage,
  removeItem,
  sendChatMessage,
  shareTextItem,
  switchGroup,
  uploadFileItem,
} from "../apis";

export const shareKeys = {
  state: (before, group) => ["share", "state", before || null, group || null],
  chat: ["share", "chat"],
};

export const useShareState = (before, groupParam) =>
  useQuery({
    queryKey: shareKeys.state(before, groupParam),
    queryFn: () => getShareState({ before, group: groupParam }),
    placeholderData: keepPreviousData,
    refetchInterval: () => (document.hidden ? false : 3000),
  });

export const useChatMessages = () =>
  useQuery({
    queryKey: shareKeys.chat,
    queryFn: getChatMessages,
    refetchInterval: () => (document.hidden ? false : 2500),
  });

export const useUploadFile = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: uploadFileItem,
    onSuccess: () => {
      toast.success("File shared");
      qc.invalidateQueries({ queryKey: ["share", "state"] });
    },
  });
};

export const useShareText = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: shareTextItem,
    onSuccess: () => {
      toast.success("Note shared");
      qc.invalidateQueries({ queryKey: ["share", "state"] });
    },
  });
};

export const useRemoveItem = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: removeItem,
    onSuccess: () => {
      toast.success("Item removed");
      qc.invalidateQueries({ queryKey: ["share", "state"] });
    },
  });
};

export const useSendMessage = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: sendChatMessage,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: shareKeys.chat });
    },
  });
};

export const useRemoveMessage = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: removeChatMessage,
    onSuccess: () => {
      toast.success("Message deleted");
      qc.invalidateQueries({ queryKey: shareKeys.chat });
    },
  });
};

export const useCreateGroup = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createGroup,
    onSuccess: (data) => {
      toast.success(`Group "${data?.name}" created`);
      qc.invalidateQueries({ queryKey: ["share"] });
    },
  });
};

export const useInviteFriend = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: inviteFriend,
    onSuccess: (data) => {
      toast.success(`Added @${data?.username}`);
      qc.invalidateQueries({ queryKey: ["share", "state"] });
    },
  });
};

export const useSwitchGroup = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: switchGroup,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["share"] });
    },
  });
};

export const useClearGroup = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: clearGroup,
    onSuccess: () => {
      toast.success("Group items and chat cleared");
      qc.invalidateQueries({ queryKey: ["share"] });
    },
  });
};

export const useDeleteGroup = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteGroup,
    onSuccess: () => {
      toast.success("Group deleted");
      qc.invalidateQueries({ queryKey: ["share"] });
    },
  });
};
