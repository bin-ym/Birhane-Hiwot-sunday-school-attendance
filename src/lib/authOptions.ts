import { AuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/mongodb";
import { User, UserRole } from "@/lib/models";

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const authOptions: AuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const email = credentials.email.trim();
        if (!email) {
          return null;
        }

        const db = await getDb();
        const isStudent = /^[A-Za-z0-9_-]+$/.test(email);
        const userFromDb = await db.collection<User>("users").findOne(
          isStudent
            ? {
                $or: [
                  { uniqueId: { $regex: new RegExp(`^${escapeRegex(email)}$`, "i") } },
                  { email: { $regex: new RegExp(`^${escapeRegex(email)}$`, "i") } },
                ],
              }
            : { email: { $regex: new RegExp(`^${escapeRegex(email)}$`, "i") } },
        );

        if (!userFromDb) {
          return null;
        }

        const passwordsMatch = await bcrypt.compare(
          credentials.password,
          userFromDb.password,
        );

        if (passwordsMatch) {
          return {
            id: userFromDb._id!.toString(),
            email: userFromDb.email,
            name: userFromDb.name,
            role: userFromDb.role,
            grade: userFromDb.grade,
            canAddStudent: userFromDb.canAddStudent,
            studentId: userFromDb.studentId,
            uniqueId: userFromDb.uniqueId,
          };
        }

        return null;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.grade = user.grade;
        token.canAddStudent = user.canAddStudent;
      }

      // Refresh permissions from DB so HR toggles apply without re-login
      if (token.id) {
        try {
          const db = await getDb();
          const { ObjectId } = await import("mongodb");
          const dbUser = await db.collection<User>("users").findOne({
            _id: new ObjectId(token.id as string),
          });
          if (dbUser) {
            token.role = dbUser.role;
            token.grade = dbUser.grade;
            token.canAddStudent = dbUser.canAddStudent ?? false;
            token.studentId = dbUser.studentId;
            token.uniqueId = dbUser.uniqueId;
          }
        } catch {
          // Keep existing token values if refresh fails
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        const sessionUser = session.user as typeof session.user & {
          id: string;
          role: UserRole;
          grade?: string | string[];
          canAddStudent?: boolean;
          studentId?: string;
          uniqueId?: string;
        };
        sessionUser.id = token.id;
        sessionUser.role = token.role;
        sessionUser.grade = token.grade;
        sessionUser.canAddStudent = token.canAddStudent;
        sessionUser.studentId = token.studentId;
        sessionUser.uniqueId = token.uniqueId;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 24 * 60 * 60,
  },
  secret: process.env.NEXTAUTH_SECRET,
};
