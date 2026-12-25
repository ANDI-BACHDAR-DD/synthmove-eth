import { LogOut } from "lucide-react";
import { logout } from "@/app/auth/actions";
import { Button } from "./ui/button";

export const SignOut = () => <form action={logout}><Button variant="ghost" size="icon" aria-label="Log out" title="Log out"><LogOut /></Button></form>;
