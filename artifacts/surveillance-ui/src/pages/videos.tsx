import { useState } from "react";
import {
  useListVideos,
  getListVideosQueryKey,
  useIngestVideo,
  useDeleteVideo,
  useProcessVideo,
  getGetVideoQueryKey,
  useListCameras,
  getListCamerasQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { StatusBadge } from "@/components/StatusBadge";
import { Plus, Trash2, PlayCircle, Loader2, Film, Clock } from "lucide-react";

const videoSchema = z.object({
  cameraId: z.coerce.number().min(1, "Select a camera"),
  filename: z.string().min(1, "Filename required"),
  filePath: z.string().optional(),
  durationSeconds: z.coerce.number().optional(),
});

export default function Videos() {
  const queryClient = useQueryClient();
  const { data: videos, isLoading } = useListVideos({}, { query: { queryKey: getListVideosQueryKey() } });
  const { data: cameras } = useListCameras({ query: { queryKey: getListCamerasQueryKey() } });
  const [isOpen, setIsOpen] = useState(false);

  const ingestVideo = useIngestVideo();
  const deleteVideo = useDeleteVideo();
  const processVideo = useProcessVideo();

  const form = useForm<z.infer<typeof videoSchema>>({
    resolver: zodResolver(videoSchema),
    defaultValues: { cameraId: 0, filename: "", filePath: "", durationSeconds: 3600 },
  });

  const onSubmit = (data: z.infer<typeof videoSchema>) => {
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

  const handleProcess = (id: number) => {
    processVideo.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
        // Poll until done
        const interval = setInterval(async () => {
          queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
          const vid = videos?.find((v) => v.id === id);
          if (vid?.status === "completed" || vid?.status === "failed") {
            clearInterval(interval);
          }
        }, 2000);
        setTimeout(() => clearInterval(interval), 120_000);
      },
    });
  };

  const handleDelete = (id: number) => {
    if (confirm("Delete this video and all its detections?")) {
      deleteVideo.mutate({ id }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
        },
      });
    }
  };

  function formatDuration(secs?: number | null) {
    if (!secs) return "—";
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  return (
    <div className="p-8 space-y-6">
      <div className="flex justify-between items-center border-b border-border pb-4">
        <h1 className="text-3xl font-mono text-primary font-bold uppercase tracking-widest">
          Video Ingestion
        </h1>
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogTrigger asChild>
            <Button className="font-mono uppercase tracking-wider">
              <Plus className="w-4 h-4 mr-2" /> Ingest Video
            </Button>
          </DialogTrigger>
          <DialogContent className="border-primary/20 bg-card">
            <DialogHeader>
              <DialogTitle className="font-mono text-primary uppercase">Register Video</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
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
                      <FormLabel className="font-mono text-xs uppercase text-muted-foreground">File Path (optional)</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="/data/recordings/..." className="font-mono bg-card border-border" />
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
                  {ingestVideo.isPending ? "Ingesting..." : "Register"}
                </Button>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="border border-border bg-card/50 rounded-sm">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent border-b border-border/50">
              <TableHead className="font-mono text-primary text-xs uppercase">ID</TableHead>
              <TableHead className="font-mono text-primary text-xs uppercase">Camera</TableHead>
              <TableHead className="font-mono text-primary text-xs uppercase">File</TableHead>
              <TableHead className="font-mono text-primary text-xs uppercase">Duration</TableHead>
              <TableHead className="font-mono text-primary text-xs uppercase">Detections</TableHead>
              <TableHead className="font-mono text-primary text-xs uppercase">Status</TableHead>
              <TableHead className="text-right font-mono text-primary text-xs uppercase">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-muted-foreground font-mono text-sm">
                  Loading video index...
                </TableCell>
              </TableRow>
            ) : videos?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-muted-foreground font-mono text-sm">
                  No videos ingested yet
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
