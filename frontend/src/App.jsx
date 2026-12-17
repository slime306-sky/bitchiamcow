import { QueryClientProvider } from "@tanstack/react-query";
import { ToastContainer } from "react-toastify";
import { queryClient } from "./app/query/queryClient";
import { TooltipProvider } from "./components/ui/tooltip";
import { useThemeStore } from "./store/themeStorage";
import { ShareWorkspacePage } from "./pages/ShareWorkspacePage";

export default function App() {
  const theme = useThemeStore((s) => s.theme);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        <ShareWorkspacePage />
      </TooltipProvider>
      <ToastContainer
        theme={theme}
        position="top-right"
        autoClose={3500}
        newestOnTop
        closeOnClick
        pauseOnHover
        limit={4}
      />
    </QueryClientProvider>
  );
}
