import { useState } from "react";
import { 
  useListCameras, 
  getListCamerasQueryKey,
  useCreateCamera,
  useUpdateCamera,
  useDeleteCamera 
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { StatusBadge } from "@/components/StatusBadge";
import { Plus, Edit, Trash2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const cameraSchema = z.object({
  name: z.string().min(1, "Name required"),
  location: z.string().optional(),
  latitude: z.coerce.number(),
  longitude: z.coerce.number(),
  streamUrl: z.string().optional(),
  status: z.enum(["active", "inactive", "error"])
});

export default function Cameras() {
  const queryClient = useQueryClient();
  const { data: cameras, isLoading } = useListCameras({ query: { queryKey: getListCamerasQueryKey() } });
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const createCamera = useCreateCamera();
  const updateCamera = useUpdateCamera();
  const deleteCamera = useDeleteCamera();

  const form = useForm<z.infer<typeof cameraSchema>>({
    resolver: zodResolver(cameraSchema),
    defaultValues: {
      name: "",
      location: "",
      latitude: 0,
      longitude: 0,
      streamUrl: "",
      status: "inactive"
    }
  });

  const onSubmit = (data: z.infer<typeof cameraSchema>) => {
    if (editingId) {
      updateCamera.mutate({ id: editingId, data: data as any }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListCamerasQueryKey() });
          setIsOpen(false);
        }
      });
    } else {
      createCamera.mutate({ data: data as any }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListCamerasQueryKey() });
          setIsOpen(false);
        }
      });
    }
  };

  const handleEdit = (camera: any) => {
    setEditingId(camera.id);
    form.reset({
      name: camera.name,
      location: camera.location || "",
      latitude: camera.latitude,
      longitude: camera.longitude,
      streamUrl: camera.streamUrl || "",
      status: camera.status
    });
    setIsOpen(true);
  };

  const handleDelete = (id: number) => {
    if (confirm("Delete this camera?")) {
      deleteCamera.mutate({ id }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListCamerasQueryKey() });
        }
      });
    }
  };

  const handleOpenNew = () => {
    setEditingId(null);
    form.reset({
      name: "",
      location: "",
      latitude: 0,
      longitude: 0,
      streamUrl: "",
      status: "inactive"
    });
    setIsOpen(true);
  };

  return (
    <div className="p-8 space-y-6">
      <div className="flex justify-between items-center border-b border-border pb-4">
        <h1 className="text-3xl font-mono text-primary font-bold uppercase tracking-widest">
          Camera Registry
        </h1>
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogTrigger asChild>
            <Button onClick={handleOpenNew} className="font-mono uppercase tracking-wider">
              <Plus className="w-4 h-4 mr-2" /> Register Camera
            </Button>
          </DialogTrigger>
          <DialogContent className="border-primary/20 bg-card">
            <DialogHeader>
              <DialogTitle className="font-mono text-primary uppercase">
                {editingId ? "Edit Camera" : "New Camera"}
              </DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Name</FormLabel>
                      <FormControl><Input {...field} /></FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="location"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Location</FormLabel>
                      <FormControl><Input {...field} /></FormControl>
                    </FormItem>
                  )}
                />
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="latitude"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Latitude</FormLabel>
                        <FormControl><Input type="number" step="any" {...field} /></FormControl>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="longitude"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Longitude</FormLabel>
                        <FormControl><Input type="number" step="any" {...field} /></FormControl>
                      </FormItem>
                    )}
                  />
                </div>
                <FormField
                  control={form.control}
                  name="streamUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Stream URL</FormLabel>
                      <FormControl><Input {...field} /></FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Status</FormLabel>
                      <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select status" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="active">Active</SelectItem>
                          <SelectItem value="inactive">Inactive</SelectItem>
                          <SelectItem value="error">Error</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
                <Button type="submit" className="w-full font-mono uppercase">
                  {editingId ? "Update" : "Save"}
                </Button>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="border border-border bg-card/50">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent border-b-border/50">
              <TableHead className="font-mono text-primary">ID</TableHead>
              <TableHead className="font-mono text-primary">Name</TableHead>
              <TableHead className="font-mono text-primary">Location</TableHead>
              <TableHead className="font-mono text-primary">Coordinates</TableHead>
              <TableHead className="font-mono text-primary">Status</TableHead>
              <TableHead className="text-right font-mono text-primary">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow><TableCell colSpan={6} className="text-center py-8">Loading...</TableCell></TableRow>
            ) : cameras?.map((camera) => (
              <TableRow key={camera.id} className="border-b-border/50 group">
                <TableCell className="font-mono text-muted-foreground">{camera.id}</TableCell>
                <TableCell className="font-medium">{camera.name}</TableCell>
                <TableCell className="text-muted-foreground">{camera.location}</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  {camera.latitude.toFixed(4)}, {camera.longitude.toFixed(4)}
                </TableCell>
                <TableCell><StatusBadge status={camera.status} /></TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Button variant="outline" size="icon" onClick={() => handleEdit(camera)}>
                      <Edit className="w-4 h-4 text-muted-foreground hover:text-primary" />
                    </Button>
                    <Button variant="outline" size="icon" onClick={() => handleDelete(camera.id)}>
                      <Trash2 className="w-4 h-4 text-destructive hover:text-destructive" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
