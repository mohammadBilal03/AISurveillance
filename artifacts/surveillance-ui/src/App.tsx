import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "next-themes";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/dashboard";
import Cameras from "@/pages/cameras";
import Videos from "@/pages/videos";
import Entities from "@/pages/entities";
import EntityDetail from "@/pages/entity-detail";
import MapPage from "@/pages/map";
import { SidebarProvider, Sidebar, SidebarContent, SidebarGroup, SidebarMenu, SidebarMenuItem, SidebarMenuButton, SidebarHeader } from "@/components/ui/sidebar";
import { Link, useLocation } from "wouter";
import { Activity, Camera, Video, Users, Map as MapIcon, ShieldAlert } from "lucide-react";
import { useEffect } from "react";

const queryClient = new QueryClient();

function AppSidebar() {
  const [location] = useLocation();

  const menu = [
    { href: "/", label: "Command Center", icon: Activity },
    { href: "/map", label: "Live Map", icon: MapIcon },
    { href: "/entities", label: "Entities", icon: Users },
    { href: "/cameras", label: "Cameras", icon: Camera },
    { href: "/videos", label: "Video Feed", icon: Video },
  ];

  return (
    <Sidebar className="border-r border-border bg-background">
      <SidebarHeader className="p-4 border-b border-border">
        <div className="flex items-center gap-2 text-primary">
          <ShieldAlert className="w-6 h-6" />
          <span className="font-bold text-lg tracking-wider">SENTINEL_AI</span>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {menu.map((item) => (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton asChild isActive={location === item.href || (item.href !== "/" && location.startsWith(item.href))}>
                  <Link href={item.href} className="flex items-center gap-2">
                    <item.icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}

function Layout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background text-foreground overflow-hidden">
        <AppSidebar />
        <main className="flex-1 flex flex-col min-h-0 overflow-auto">
          {children}
        </main>
      </div>
    </SidebarProvider>
  );
}

function Router() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/cameras" component={Cameras} />
        <Route path="/videos" component={Videos} />
        <Route path="/entities" component={Entities} />
        <Route path="/entities/:id" component={EntityDetail} />
        <Route path="/map" component={MapPage} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  return (
    <ThemeProvider defaultTheme="dark" attribute="class" forcedTheme="dark">
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <Router />
          </WouterRouter>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
