import { useState, useRef, useCallback } from "react";
import {
  useListVideos,
  getListVideosQueryKey,
  useDeleteVideo,
  useProcessVideo,
  useListCameras,
  getListCamerasQueryKey,
  useIngestVideo,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { StatusBadge } from "@/components/StatusBadge";
import { Plus, Trash2, PlayCircle, Loader2, Film, Clock, Upload, FolderOpen, CheckCircle2, AlertCircle } from "lucide-react";

const VIDEO_EXTS = [".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v", ".ts"];

const registerSchema = z.object({
  cameraId: z.coerce.number().min(1, "Select a camera"),
  filename: z.string().min(1, "Filename required"),
  filePath: z.string().optional(),
  durationSeconds: z.coerce.number().optional(),
});

type UploadState =
  | { phase: "idle" }
  | { phase: "uploading"; progress: number; filename: string }
  | { phase: "processing"; videoId: number; filename: string }
  | { phase: "done"; filename: string }
  | { phase: "error"; message: string };

export default function Videos() {
  const queryClient = useQueryClient();
  const { data: videos, isLoading } = useListVideos({}, { query: { queryKey: getListVideosQueryKey() } });
  const { data: cameras } = useListCameras({ query: { queryKey: getListCamerasQueryKey() } });
  const [isOpen, setIsOpen] = useState(false);
  const [uploadCameraId, setUploadCameraId] = useState<number>(0);
  const [uploadState, setUploadState] = useState<UploadState>({ phase: "idle" });
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const ingestVideo = useIngestVideo();
  const deleteVideo = useDeleteVideo();
  const processVideo = useProcessVideo();

  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { cameraId: 0, filename: "", filePath: "", durationSeconds: 3600 },
  });

  const onRegister = (data: z.infer<typeof registerSchema>) => {
    ingestVideo.mutate(
      { data: { cameraId: data.cameraId, filename: data.filename, filePath: data.filePath, durationSeconds: data.durationSeconds } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
          setIsOpen(false);
          form.reset();
        },
      }
    );
  };

  const uploadFile = useCallback((file: File) => {
    if (!uploadCameraId) {
      setUploadState({ phase: "error", message: "Select a camera first." });
      return;
    }

    const ext = "." + file.name.split(".").pop()?.toLowerCase();
    if (!VIDEO_EXTS.includes(ext)) {
      setUploadState({ phase: "error", message: `Unsupported format. Use: ${VIDEO_EXTS.join(", ")}` });
      return;
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("cameraId", String(uploadCameraId));
    formData.append("autoProcess", "true");

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;

    setUploadState({ phase: "uploading", progress: 0, filename: file.name });

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        setUploadState({ phase: "uploading", progress: pct, filename: file.name });
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const video = JSON.parse(xhr.responseText);
        queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });

        if (video.status === "processing") {
          setUploadState({ phase: "processing", videoId: video.id, filename: file.name });
          // Poll until done
          const interval = setInterval(() => {
            queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
            const current = queryClient
              .getQueryData<{ id: number; status: string }[]>(getListVideosQueryKey())
              ?.find((v) => v.id === video.id);
            if (current?.status === "completed" || current?.status === "failed") {
              clearInterval(interval);
              setUploadState({ phase: "done", filename: file.name });
            }
          }, 2000);
          setTimeout(() => {
            clearInterval(interval);
            setUploadState({ phase: "done", filename: file.name });
          }, 300_000);
        } else {
          setUploadState({ phase: "done", filename: file.name });
        }
      } else {
        try {
          const err = JSON.parse(xhr.responseText);
          setUploadState({ phase: "error", message: err.error ?? "Upload failed." });
        } catch {
          setUploadState({ phase: "error", message: "Upload failed." });
        }
      }
    };

    xhr.onerror = () => setUploadState({ phase: "error", message: "Network error during upload." });
    xhr.open("POST", "/api/videos/upload");
    xhr.send(formData);
  }, [uploadCameraId, queryClient]);

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  }, [uploadFile]);

  const handleProcess = (id: number) => {
    processVideo.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
        const interval = setInterval(() => {
          queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
          const vid = videos?.find((v) => v.id === id);
          if (vid?.status === "completed" || vid?.status === "failed") clearInterval(interval);
        }, 2000);
        setTimeout(() => clearInterval(interval), 120_000);
      },
    });
  };

  const handleDelete = (id: number) => {
    if (confirm("Delete this video and all its detections?")) {
      deleteVideo.mutate({ id }, {
        onSuccess: () => queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() }),
      });
    }
  };

  function formatDuration(secs?: number | null) {
    if (!secs) return "—";
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  function formatBytes(bytes?: number | null) {
    if (!bytes) return "—";
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  const resetUpload = () => {
    setUploadState({ phase: "idle" });
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="p-8 space-y-6">
      <div className="flex justify-between items-center border-b border-border pb-4">
        <h1 className="text-3xl font-mono text-primary font-bold uppercase tracking-widest">
          Video Feed
        </h1>
        <Dialog open={isOpen} onOpenChange={(v) => { setIsOpen(v); if (!v) resetUpload(); }}>
          <DialogTrigger asChild>
            <Button className="font-mono uppercase tracking-wider">
              <Plus className="w-4 h-4 mr-2" /> Ingest Video
            </Button>
          </DialogTrigger>
          <DialogContent className="border-primary/20 bg-card max-w-lg">
            <DialogHeader>
              <DialogTitle className="font-mono text-primary uppercase">Ingest Video</DialogTitle>
            </DialogHeader>

            <Tabs defaultValue="upload" className="mt-2">
              <TabsList className="w-full font-mono bg-muted/30">
                <TabsTrigger value="upload" className="flex-1 text-xs uppercase tracking-wider">
                  <Upload className="w-3.5 h-3.5 mr-1.5" /> Upload File
                </TabsTrigger>
                <TabsTrigger value="path" className="flex-1 text-xs uppercase tracking-wider">
                  <FolderOpen className="w-3.5 h-3.5 mr-1.5" /> Server Path
                </TabsTrigger>
              </TabsList>

              {/* ── UPLOAD TAB ── */}
              <TabsContent value="upload" className="space-y-4 mt-4">
                {/* Camera selector */}
                <div className="space-y-1.5">
                  <label className="font-mono text-xs uppercase text-muted-foreground">Camera</label>
                  <Select
                    value={uploadCameraId ? String(uploadCameraId) : ""}
                    onValueChange={(v) => setUploadCameraId(Number(v))}
                  >
                    <SelectTrigger className="bg-card border-border font-mono text-sm">
                      <SelectValue placeholder="Assign to camera..." />
                    </SelectTrigger>
                    <SelectContent>
                      {cameras?.map((cam) => (
                        <SelectItem key={cam.id} value={String(cam.id)}>
                          {cam.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Drop zone */}
                {uploadState.phase === "idle" || uploadState.phase === "error" ? (
                  <>
                    <div
                      onDrop={handleDrop}
                      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                      onDragLeave={() => setIsDragging(false)}
                      onClick={() => fileInputRef.current?.click()}
                      className={`
                        relative border-2 border-dashed rounded-sm cursor-pointer transition-all
                        flex flex-col items-center justify-center gap-3 py-10 px-6 text-center
                        ${isDragging
                          ? "border-primary bg-primary/10 scale-[1.01]"
                          : "border-border hover:border-primary/50 hover:bg-muted/20"
                        }
                      `}
                    >
                      <Film className={`w-10 h-10 ${isDragging ? "text-primary" : "text-muted-foreground/40"}`} />
                      <div>
                        <p className="font-mono text-sm text-foreground">
                          {isDragging ? "Drop to upload" : "Drag video here, or click to browse"}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground/60 mt-1">
                          MP4 · AVI · MOV · MKV · WebM · up to 4 GB
                        </p>
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept={VIDEO_EXTS.join(",")}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadFile(f);
                        }}
                      />
                    </div>
                    {uploadState.phase === "error" && (
                      <div className="flex items-center gap-2 text-destructive text-xs font-mono">
                        <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                        {uploadState.message}
                      </div>
                    )}
                  </>
                ) : uploadState.phase === "uploading" ? (
                  <div className="space-y-3 py-6">
                    <div className="flex items-center justify-between font-mono text-xs">
                      <span className="text-foreground truncate max-w-[280px]">{uploadState.filename}</span>
                      <span className="text-primary ml-3">{uploadState.progress}%</span>
                    </div>
                    <Progress value={uploadState.progress} className="h-2" />
                    <p className="text-xs font-mono text-muted-foreground text-center">
                      Uploading to server…
                    </p>
                  </div>
                ) : uploadState.phase === "processing" ? (
                  <div className="flex flex-col items-center gap-3 py-8">
                    <Loader2 className="w-8 h-8 text-primary animate-spin" />
                    <p className="font-mono text-sm text-foreground">{uploadState.filename}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      AI processing in progress… watch the table below
                    </p>
                    <Button variant="outline" size="sm" className="font-mono text-xs mt-2" onClick={() => { setIsOpen(false); resetUpload(); }}>
                      Close & Monitor
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3 py-8">
                    <CheckCircle2 className="w-8 h-8 text-green-400" />
                    <p className="font-mono text-sm text-foreground">{uploadState.filename}</p>
                    <p className="font-mono text-xs text-muted-foreground">Processing complete</p>
                    <div className="flex gap-2 mt-2">
                      <Button variant="outline" size="sm" className="font-mono text-xs" onClick={resetUpload}>
                        Upload Another
                      </Button>
                      <Button size="sm" className="font-mono text-xs" onClick={() => { setIsOpen(false); resetUpload(); }}>
                        Done
                      </Button>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* ── SERVER PATH TAB ── */}
              <TabsContent value="path" className="mt-4">
                <Form {...form}>
                  <form onSubmit={form.handleSubmit(onRegister)} className="space-y-4">
                    <FormField
                      control={form.control}
                      name="cameraId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="font-mono text-xs uppercase text-muted-foreground">Camera</FormLabel>
                          <Select onValueChange={(v) => field.onChange(Number(v))} value={String(field.value)}>
                            <FormControl>
                              <SelectTrigger className="bg-card border-border">
                                <SelectValue placeholder="Select camera..." />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {cameras?.map((cam) => (
                                <SelectItem key={cam.id} value={String(cam.id)}>
                                  {cam.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="filename"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="font-mono text-xs uppercase text-muted-foreground">Filename</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="cam1_20260612.mp4" className="font-mono bg-card border-border" />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="filePath"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="font-mono text-xs uppercase text-muted-foreground">Server File Path</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="/data/recordings/cam1.mp4" className="font-mono bg-card border-border" />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="durationSeconds"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="font-mono text-xs uppercase text-muted-foreground">Duration (seconds)</FormLabel>
                          <FormControl>
                            <Input type="number" {...field} className="font-mono bg-card border-border" />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <Button type="submit" className="w-full font-mono uppercase" disabled={ingestVideo.isPending}>
                      {ingestVideo.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Film className="w-4 h-4 mr-2" />}
                      {ingestVideo.isPending ? "Registering..." : "Register"}
                    </Button>
                  </form>
                </Form>
              </TabsContent>
            </Tabs>
          </DialogContent>
        </Dialog>
      </div>

      {/* Video table */}
      <div className="border border-border bg-card/50 rounded-sm">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent border-b border-border/50">
              <TableHead className="font-mono text-primary text-xs uppercase">ID</TableHead>
              <TableHead className="font-mono text-primary text-xs uppercase">Camera</TableHead>
              <TableHead className="font-mono text-primary text-xs uppercase">File</TableHead>
              <TableHead className="font-mono text-primary text-xs uppercase">Size</TableHead>
              <TableHead className="font-mono text-primary text-xs uppercase">Duration</TableHead>
              <TableHead className="font-mono text-primary text-xs uppercase">Detections</TableHead>
              <TableHead className="font-mono text-primary text-xs uppercase">Status</TableHead>
              <TableHead className="text-right font-mono text-primary text-xs uppercase">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-12 text-muted-foreground font-mono text-sm">
                  Loading video index...
                </TableCell>
              </TableRow>
            ) : videos?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-12 text-muted-foreground font-mono text-sm">
                  No videos ingested yet — click Ingest Video to upload your first file
                </TableCell>
              </TableRow>
            ) : (
              videos?.map((video) => (
                <TableRow key={video.id} className="border-b border-border/30 hover:bg-muted/10">
                  <TableCell className="font-mono text-muted-foreground text-xs">{video.id}</TableCell>
                  <TableCell className="font-medium text-sm">{video.cameraName || `Camera ${video.cameraId}`}</TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs max-w-[200px] truncate">
                    {video.filename}
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs">
                    {formatBytes(video.fileSize)}
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs">
                    <div className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDuration(video.durationSeconds)}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs">
                    {video.detectionCount ?? 0}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1.5">
                      <StatusBadge status={video.status} />
                      {video.status === "processing" && video.processingProgress != null && (
                        <Progress value={video.processingProgress} className="h-1 w-20" />
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {(video.status === "pending" || video.status === "failed") && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleProcess(video.id)}
                          disabled={processVideo.isPending}
                          className="font-mono uppercase text-xs h-7 text-primary border-primary/20"
                        >
                          {processVideo.isPending ? (
                            <Loader2 className="w-3 h-3 animate-spin mr-1" />
                          ) : (
                            <PlayCircle className="w-3 h-3 mr-1" />
                          )}
                          Process
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => handleDelete(video.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
