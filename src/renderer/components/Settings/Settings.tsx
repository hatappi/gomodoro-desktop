import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  CssBaseline,
  Divider,
  Stack,
  ThemeProvider,
  Typography,
} from "@mui/material";
import type { UpdateStatus } from "../../../shared/types/update";
import { theme } from "../../styles/theme";

function updateMessage(status: UpdateStatus): string {
  switch (status.state) {
    case "unavailable":
      return "Updates are not available in this build.";
    case "idle":
      return "Updates are checked automatically.";
    case "checking":
      return "Checking for updates…";
    case "downloading":
      return "Downloading the new version…";
    case "upToDate":
      return "Gomodoro is up to date.";
    case "ready":
      return `${status.releaseName || "A new version"} is ready to install.`;
    case "failed":
      return `Could not check for updates: ${status.message}`;
  }
}

type RowProps = {
  label: string;
  description: string;
  isError?: boolean;
  children?: React.ReactNode;
};

function Row({ label, description, isError, children }: RowProps) {
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: "center", py: 1.75 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {label}
        </Typography>
        <Typography
          variant="caption"
          role="status"
          title={description}
          sx={{
            color: isError ? "error.main" : "text.secondary",
            // A long error must not push the other rows out of the window.
            display: "-webkit-box",
            WebkitBoxOrient: "vertical",
            WebkitLineClamp: 2,
            overflow: "hidden",
            overflowWrap: "anywhere",
          }}
        >
          {description}
        </Typography>
      </Box>
      {children}
    </Stack>
  );
}

export default function Settings(): React.ReactElement {
  const [version, setVersion] = useState("");
  const [status, setStatus] = useState<UpdateStatus | null>(null);

  useEffect(() => {
    const off = window.electronAPI.onUpdateStatus(setStatus);
    void window.electronAPI.getVersion().then(setVersion);
    void window.electronAPI.getUpdateStatus().then(setStatus);
    return off;
  }, []);

  const isBusy =
    status?.state === "checking" || status?.state === "downloading";

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Stack
        divider={<Divider />}
        sx={{ height: "100vh", justifyContent: "center", px: 3 }}
      >
        <Row label="Version" description={version} />
        <Row
          label="Updates"
          description={status ? updateMessage(status) : ""}
          isError={status?.state === "failed"}
        >
          {status?.state === "ready" ? (
            <Button
              size="small"
              onClick={() => void window.electronAPI.restartToUpdate()}
            >
              Restart to Update
            </Button>
          ) : (
            <Button
              size="small"
              variant="outlined"
              disabled={!status || status.state === "unavailable" || isBusy}
              onClick={() => void window.electronAPI.checkForUpdates()}
              sx={{ flexShrink: 0 }}
            >
              Check for Updates
            </Button>
          )}
        </Row>
        <Row label="Logs" description="Useful when you report a problem.">
          <Button
            size="small"
            variant="outlined"
            onClick={() => void window.electronAPI.showLogFile()}
            sx={{ flexShrink: 0 }}
          >
            Show in Finder
          </Button>
        </Row>
      </Stack>
    </ThemeProvider>
  );
}
