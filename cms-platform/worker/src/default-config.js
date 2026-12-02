/**
 * Default live-managed configuration for the portfolio site.
 * Multi-site compatible: new sites receive a clean starter config.
 */
export function createDefaultSiteConfig(siteName = "Debela Kebede") {
  return {
    schemaVersion: 1,
    site: {
      titleSuffix: siteName,
      maintenanceMode: false,
      maintenanceTitle: "Scheduled Update in Progress",
      maintenanceMessage: "This website is currently being updated. Please check back in a moment.",
      bannerEnabled: false,
      bannerText: "",
      bannerLinkText: "",
      bannerLinkUrl: "",
      bannerTone: "info"
    },
    profile: {
      name: "Debela Kebede",
      title: "Software Engineer | Architecting Intelligent Solutions",
      photoUrl: "images/profile-photo.jpg",
      heroPhotoUrl: "images/profile-hero.jpg",
      email: "debsakiya@gmail.com",
      githubUrl: "https://github.com/Debela-Kebede",
      linkedinUrl: "https://www.linkedin.com/in/debela-kebede-52084b399/",
      telegramUrl: "https://t.me/Eternal_Security",
      cvUrl: ""
    },
    hero: {
      greeting: "Hello, I'm",
      name: "Debela Kebede",
      title: "Software Engineer | Architecting Intelligent Solutions",
      description:
        "Passionate about building scalable web applications and solving complex problems through innovative software solutions.",
      stats: [
        { icon: "fas fa-code", number: "6+", label: "Projects" },
        { icon: "fas fa-briefcase", number: "5+", label: "Experiences" },
        { icon: "fas fa-certificate", number: "8+", label: "Certificates" }
      ]
    },
    theme: {
      bgPrimary: "#0d1117",
      bgSecondary: "#161b22",
      bgTertiary: "#1c2128",
      textPrimary: "#e6edf3",
      textSecondary: "#8b949e",
      borderColor: "#30363d",
      accentBlue: "#58a6ff",
      accentPurple: "#bc8cff",
      accentGreen: "#56d364",
      accentOrange: "#f89a5e",
      accentPink: "#f778ba",
      customCss: ""
    },
    projects: {
      overrideStatic: false,
      items: [
        {
          id: "sibuu-hotel",
          title: "SIBUU Hotel Reservation Platform",
          type: "Commercial",
          icon: "fas fa-hotel",
          date: "2026",
          description:
            "Full-featured hotel reservation system with role-based authentication, booking management, room availability tracking, and user dashboard.",
          highlightNote: "Create your own account to explore the demo",
          imageUrl: "https://via.placeholder.com/800x500/161b22/f89a5e?text=SIBUU+Hotel+Platform",
          liveUrl: "https://sibuu-hotel-reservation-platform.netlify.app/",
          repoUrl: "",
          techStack: ["React.js", "Node.js", "MongoDB", "Express"],
          features: [
            "User Authentication",
            "Room Booking System",
            "Role Management",
            "Responsive Design"
          ]
        },
        {
          id: "siree-library",
          title: "Siree Preparatory School - Library Platform",
          type: "Educational",
          icon: "fas fa-book",
          date: "2024",
          description:
            "Comprehensive library management platform for Siree Preparatory School with role-based access control, book tracking, student records, and automated lending system.",
          highlightNote: "",
          imageUrl: "https://via.placeholder.com/800x500/161b22/bc8cff?text=Library+Platform",
          liveUrl: "https://deby-sire-secondary-school.netlify.app",
          repoUrl: "",
          techStack: ["HTML5", "CSS3", "JavaScript"],
          features: [
            "User Authentication",
            "Book Management",
            "Role-Based Access",
            "Student Records"
          ]
        }
      ]
    },
    certificates: {
      overrideStatic: false,
      items: [
        {
          id: "aws-saa",
          title: "AWS Certified Solutions Architect",
          issuer: "Amazon Web Services",
          date: "Issued: 2025 • Valid until 2028",
          icon: "fab fa-aws",
          tags: ["Cloud", "Architecture"],
          verifyUrl: ""
        },
        {
          id: "meta-react",
          title: "Advanced React & Redux",
          issuer: "Meta / Coursera",
          date: "Issued: 2024",
          icon: "fab fa-react",
          tags: ["Frontend", "React"],
          verifyUrl: ""
        }
      ]
    }
  };
}
