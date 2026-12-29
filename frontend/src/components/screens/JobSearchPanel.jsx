import React, { useState, useEffect, useRef } from "react";
import { ArrowLeft, ArrowRight, BarChart3, Bookmark, BookOpen, Briefcase, Building2, Check, ChevronDown, ChevronRight, Clock, FileCheck2, FileText, GraduationCap, Hotel, Laptop, MapPin, Megaphone, Navigation, Palette, Plane, Scale, Search, SlidersHorizontal, Stethoscope, Truck, Wrench, X } from "lucide-react";
import { matchJob, sortByMatch, completeProfile, resumeQuery } from "../../utils/resumeMatch";
import { searchJobs, readResumeProfile, explainJobFit } from "../../lib/jobsApi";
import { extractFileText } from "../../lib/fileText";
import { cachedCompanyLogo, lookupCompanyLogo } from "../../utils/companyLogos";
import NearbyMapCard from "../chat/NearbyMapCard";
import { normalizeJob, closedReason, deadlineLabel, isInternshipQuery, searchParams, POSTED_OPTIONS, MAX_OPEN_DAYS, payPeriodSuffix, matchesWorkType, homeCountry, countryName, namesAPlace } from "../../utils/jobListings";

// ─── CATEGORY DEFINITIONS ─────────────────────────────────────────────────────
// Each category has: company pool, salary range, city pool, color, skill pool, description template

const CAT = {
  SOFT: {
    color: "#0052CC",
    companies: ["Infosys","TCS","Wipro","HCL Technologies","Accenture India","IBM India","Capgemini","Cognizant","Tech Mahindra","Google India","Microsoft India","Amazon India","Flipkart","Razorpay","Paytm","Zoho","Freshworks","Swiggy","Zomato","Ola","CRED","PhonePe","Byju's","Meesho","MakeMyTrip"],
    salary: { entry:[400000,700000], mid:[800000,1600000], senior:[1600000,3500000], currency:"₹" },
    cities: ["Bangalore","Hyderabad","Pune","Chennai","Mumbai","Noida","Gurgaon","Delhi"],
    desc: (t) => `Build and maintain scalable ${t} solutions. Work in an agile team, participate in code reviews, and ship high-quality software to production.`,
    resp: (t) => [`Write clean, maintainable, and efficient code for ${t} applications.`, `Collaborate with designers, product managers, and other engineers.`, `Participate in code reviews and architectural discussions.`, `Troubleshoot, debug, and upgrade existing software systems.`],
    skills: { default:["Problem Solving","Git","Agile/Scrum","Communication","SQL"], react:["React","JavaScript","TypeScript","Redux","CSS"], angular:["Angular","TypeScript","RxJS","HTML","CSS"], vue:["Vue.js","JavaScript","Vuex","HTML","CSS"], node:["Node.js","Express","MongoDB","REST API","JavaScript"], java:["Java","Spring Boot","Hibernate","SQL","Maven"], python:["Python","Django/FastAPI","SQL","REST APIs","Linux"], php:["PHP","Laravel","MySQL","HTML","JavaScript"], "c++":["C++","OOP","Data Structures","Linux","Algorithms"], "c#":["C#","ASP.NET","Entity Framework","SQL Server","Azure"], go:["Go","gRPC","Docker","Kubernetes","PostgreSQL"], kotlin:["Kotlin","Android SDK","Jetpack Compose","Firebase","REST APIs"], swift:["Swift","SwiftUI","Xcode","Core Data","REST APIs"], flutter:["Flutter","Dart","Firebase","REST APIs","Android/iOS"], android:["Java/Kotlin","Android SDK","Jetpack","SQLite","REST APIs"], ios:["Swift","Objective-C","Xcode","Core Data","UIKit"], rust:["Rust","Systems Programming","Concurrency","WebAssembly","CLI"], ruby:["Ruby","Rails","PostgreSQL","Redis","REST APIs"], laravel:["PHP","Laravel","MySQL","Blade","REST APIs"], django:["Python","Django","PostgreSQL","Celery","REST APIs"] },
  },
  AI: {
    color: "#7c3aed",
    companies: ["Google India","Microsoft India","Amazon India","IBM Research","Samsung R&D India","Intel India","Qualcomm India","Nvidia India","Flipkart","Ola","Freshworks","Mu Sigma","Fractal Analytics","Tiger Analytics","Manthan","Crayon Data","DataWeave","Sigmoid"],
    salary: { entry:[600000,1000000], mid:[1200000,2200000], senior:[2200000,5000000], currency:"₹" },
    cities: ["Bangalore","Hyderabad","Pune","Chennai","Gurgaon","Mumbai"],
    desc: (t) => `Develop and deploy ${t} systems at scale. Work with large datasets, design ML pipelines, and collaborate with product teams to drive AI-driven features.`,
    resp: (t) => [`Design, train, and deploy machine learning models.`, `Analyze large, complex datasets to extract actionable insights.`, `Build and optimize data pipelines and infrastructure.`, `Stay up-to-date with the latest AI/ML research and technologies.`],
    skills: { default:["Python","Statistics","SQL","Machine Learning","Data Visualization"], "machine learning":["Python","Scikit-learn","TensorFlow","PyTorch","Feature Engineering"], "deep learning":["PyTorch","TensorFlow","CNNs","RNNs","GPU Training"], "data scientist":["Python","SQL","Statistics","Tableau","Machine Learning"], "data analyst":["SQL","Python","Excel","Tableau/Power BI","Statistics"], "data engineer":["Spark","Airflow","Kafka","SQL","Python"], nlp:["Python","HuggingFace","Transformers","spaCy","NLP"], "computer vision":["OpenCV","PyTorch","CNN","YOLO","Image Processing"], mlops:["MLflow","Kubeflow","Docker","Kubernetes","CI/CD"], "ai researcher":["Python","Research Papers","PyTorch","Mathematics","NLP/CV"], "generative ai":["LLMs","LangChain","RAG","Prompt Engineering","Python"], llm:["LLMs","LangChain","RAG","Vector DBs","OpenAI API"], "prompt engineer":["Prompt Engineering","LLMs","Python","NLP","API Integration"] },
  },
  DEVOPS: {
    color: "#0891b2",
    companies: ["Amazon India","Google India","Microsoft India","Infosys","TCS","HCL","Wipro","Accenture","Rackspace India","Thoughtworks","Publicis Sapient","Deloitte India","Mindtree","Mphasis"],
    salary: { entry:[500000,900000], mid:[1000000,2000000], senior:[2000000,4000000], currency:"₹" },
    cities: ["Bangalore","Hyderabad","Pune","Chennai","Mumbai","Gurgaon"],
    desc: (t) => `Design, implement, and manage ${t} infrastructure. Automate deployment pipelines, ensure high availability, and improve system observability.`,
    resp: (t) => [`Automate deployment, scaling, and management of containerized applications.`, `Implement and maintain CI/CD pipelines.`, `Monitor system performance, troubleshoot issues, and ensure high availability.`, `Manage cloud infrastructure and ensure robust security practices.`],
    skills: { default:["Linux","Docker","CI/CD","Shell Scripting","Monitoring"], devops:["Docker","Kubernetes","Jenkins","Terraform","AWS"], "cloud engineer":["AWS/Azure/GCP","Terraform","Kubernetes","Networking","IAM"], sre:["SLOs","Incident Management","Kubernetes","Go/Python","Observability"], aws:["AWS","EC2","S3","Lambda","CloudFormation"], azure:["Azure","ARM Templates","Azure DevOps","AKS","Logic Apps"], "google cloud":["GCP","GKE","BigQuery","Cloud Run","Terraform"] },
  },
  ENGG: {
    color: "#b45309",
    companies: ["L&T","Tata Steel","Mahindra","BHEL","Siemens India","ABB India","Honeywell India","Bosch India","Reliance Industries","Adani Group","ONGC","NTPC","ISRO","DRDO","HAL","Indian Oil","Vedanta","JSW Steel"],
    salary: { entry:[300000,600000], mid:[700000,1400000], senior:[1400000,2800000], currency:"₹" },
    cities: ["Mumbai","Pune","Chennai","Bangalore","Hyderabad","Ahmedabad","Delhi","Kolkata"],
    desc: (t) => `Apply engineering principles to design, develop, and optimize ${t} systems. Work on large-scale projects in a dynamic manufacturing or infrastructure environment.`,
    resp: (t) => [`Design and develop engineering solutions for ${t} projects.`, `Perform calculations, simulations, and testing of materials and components.`, `Ensure compliance with safety regulations and industry standards.`, `Collaborate with cross-functional teams to oversee project execution.`],
    skills: { default:["AutoCAD","MS Project","Problem Solving","Technical Drawing","Teamwork"], mechanical:["AutoCAD","SolidWorks","CATIA","Thermodynamics","Manufacturing"], civil:["AutoCAD","STAAD Pro","Revit","Structural Analysis","Site Management"], electrical:["PLC","SCADA","Electrical Design","Power Systems","AutoCAD Electrical"], electronics:["PCB Design","Embedded C","VLSI","Signal Processing","MATLAB"], chemical:["Process Simulation","HAZOP","Piping","Safety Standards","Thermodynamics"], aerospace:["CATIA","ANSYS","CFD","Structural Analysis","Avionics"], automobile:["CAD","Vehicle Dynamics","Engine Design","Testing","Quality"] },
  },
  HEALTH: {
    color: "#0f766e",
    companies: ["Apollo Hospitals","Fortis Healthcare","Manipal Hospitals","Narayana Health","Max Healthcare","AIIMS","Medanta","Columbia Asia","Aster DM Healthcare","Rainbow Hospitals","Yashoda Hospitals","Sunshine Hospitals","Kovai Medical Center","Sir Ganga Ram Hospital"],
    salary: { entry:[250000,500000], mid:[600000,1200000], senior:[1500000,4000000], currency:"₹" },
    cities: ["Bangalore","Hyderabad","Chennai","Mumbai","Delhi","Pune","Kolkata","Kochi"],
    desc: (t) => `Provide quality healthcare as a ${t}. Work in a modern hospital setting with access to advanced medical equipment and an experienced multidisciplinary team.`,
    resp: (t) => [`Provide specialized care, diagnosis, and treatment plans as a ${t}.`, `Maintain accurate and detailed patient medical records.`, `Collaborate effectively with nursing staff and other medical professionals.`, `Adhere strictly to healthcare regulations, ethics, and safety protocols.`],
    skills: { default:["Patient Care","Clinical Knowledge","Communication","Medical Ethics","Teamwork"], doctor:["Clinical Diagnosis","Patient Management","Medical Records","Emergency Care","Prescription"], nurse:["Patient Care","IV Therapy","Wound Care","Vital Signs","Medical Documentation"], pharmacist:["Drug Dispensing","Clinical Pharmacy","Drug Interactions","Inventory","Patient Counseling"], physiotherapist:["Rehabilitation","Exercise Therapy","Manual Therapy","Patient Assessment","EMG"] },
  },
  EDU: {
    color: "#1e40af",
    companies: ["Delhi Public School","Kendriya Vidyalaya","Narayana Group","Allen Career Institute","Aakash Institute","Amity University","Manipal University","VIT","SRM University","Christ University","Presidency College","IIT (Faculty)","NIT (Faculty)","IIM (Faculty)"],
    salary: { entry:[250000,450000], mid:[500000,900000], senior:[900000,2000000], currency:"₹" },
    cities: ["Delhi","Bangalore","Hyderabad","Chennai","Mumbai","Kolkata","Pune","Ahmedabad"],
    desc: (t) => `Inspire and educate students as a ${t}. Design curriculum, deliver engaging lessons, and contribute to a vibrant academic community.`,
    resp: (t) => [`Develop engaging lesson plans and curriculum tailored to student needs.`, `Deliver lectures, evaluate student progress, and provide constructive feedback.`, `Maintain a positive, organized, and inclusive classroom environment.`, `Participate in academic research, faculty meetings, and institutional development.`],
    skills: { default:["Communication","Curriculum Design","Lesson Planning","Classroom Management","Assessment"], teacher:["Subject Expertise","Pedagogy","Classroom Management","Assessment","Communication"], professor:["Research","Publications","Curriculum Design","Mentorship","Academic Writing"] },
  },
  FINANCE: {
    color: "#064e3b",
    companies: ["HDFC Bank","ICICI Bank","SBI","Axis Bank","Kotak Mahindra","KPMG India","Deloitte India","PwC India","EY India","Grant Thornton","Bajaj Finance","Muthoot Finance","Tata Capital","L&T Finance","Mahindra Finance"],
    salary: { entry:[350000,650000], mid:[700000,1400000], senior:[1500000,3500000], currency:"₹" },
    cities: ["Mumbai","Delhi","Bangalore","Hyderabad","Chennai","Pune","Kolkata","Gurgaon"],
    desc: (t) => `Join our finance team as a ${t}. Manage financial operations, prepare reports, and provide strategic insights to drive business decisions.`,
    resp: (t) => [`Analyze financial data, identify trends, and develop financial models.`, `Prepare accurate financial reports, budgets, and forecasts.`, `Ensure compliance with accounting standards and tax regulations.`, `Provide strategic recommendations to optimize costs and improve profitability.`],
    skills: { default:["Excel","Tally","Financial Reporting","MS Office","Communication"], accountant:["Tally","GST","TDS","Financial Statements","MS Excel"], "chartered accountant":["CA Qualification","Audit","Tax","Financial Analysis","ERP"], "financial analyst":["Excel","Financial Modelling","Valuation","Bloomberg","Python/R"], auditor:["Audit Standards","Risk Assessment","Financial Reporting","ERP","Communication"] },
  },
  MKTG: {
    color: "#be185d",
    companies: ["Hindustan Unilever","P&G India","ITC","Nestle India","Amazon India","Flipkart","Nykaa","Swiggy","Zomato","OYO","Urban Company","MakeMyTrip","Cars24","Meesho","Myntra"],
    salary: { entry:[300000,600000], mid:[700000,1400000], senior:[1500000,3000000], currency:"₹" },
    cities: ["Mumbai","Bangalore","Delhi","Gurgaon","Hyderabad","Chennai","Pune"],
    desc: (t) => `Drive growth as a ${t}. Develop and execute campaigns, analyse performance metrics, and build brand presence across digital and offline channels.`,
    resp: (t) => [`Develop and execute innovative marketing campaigns and strategies.`, `Analyze market trends, customer behavior, and campaign performance metrics.`, `Manage digital advertising budgets to maximize ROI.`, `Collaborate with sales and product teams to drive brand growth.`],
    skills: { default:["Google Analytics","Social Media","Communication","MS Excel","Creative Thinking"], seo:["SEO","Google Search Console","Ahrefs/SEMrush","Content Writing","Technical SEO"], sem:["Google Ads","Meta Ads","PPC","Campaign Management","Analytics"], "digital marketing":["Google Ads","Facebook Ads","SEO","Content","Analytics"], sales:["CRM","Negotiation","Client Handling","Target Achievement","Communication"], "business development":["Lead Generation","CRM","Networking","Proposals","Negotiation"] },
  },
  DESIGN: {
    color: "#9333ea",
    companies: ["Swiggy","Zomato","Flipkart","Ola","PhonePe","Razorpay","CRED","Byju's","Urban Company","Freshworks","Zoho","Mindtree","Thoughtworks","Infosys BPO","Mphasis"],
    salary: { entry:[350000,650000], mid:[700000,1400000], senior:[1500000,3000000], currency:"₹" },
    cities: ["Bangalore","Hyderabad","Pune","Mumbai","Chennai","Delhi"],
    desc: (t) => `Create beautiful and functional designs as a ${t}. Collaborate with product and engineering teams to deliver exceptional user experiences.`,
    resp: (t) => [`Create user-centered designs by understanding business requirements and user feedback.`, `Develop wireframes, high-fidelity mockups, and interactive prototypes.`, `Maintain and evolve design systems and UI component libraries.`, `Collaborate closely with developers to ensure accurate implementation of designs.`],
    skills: { default:["Figma","Adobe Creative Suite","Communication","Attention to Detail","Portfolio"], "ui/ux":["Figma","User Research","Wireframing","Prototyping","Design Systems"], graphic:["Adobe Illustrator","Photoshop","InDesign","Typography","Branding"], "motion":["After Effects","Premiere Pro","Animation","Motion Graphics","Storyboarding"] },
  },
  LEGAL: {
    color: "#374151",
    companies: ["Cyril Amarchand Mangaldas","AZB & Partners","Shardul Amarchand","Khaitan & Co","JSA Law","S&R Associates","Luthra & Luthra","Nishith Desai Associates","Trilegal","Samvad Partners","Tata Group Legal","Infosys Legal","HDFC Legal","Wipro Legal"],
    salary: { entry:[400000,700000], mid:[800000,1800000], senior:[2000000,5000000], currency:"₹" },
    cities: ["Mumbai","Delhi","Bangalore","Chennai","Hyderabad","Pune","Kolkata"],
    desc: (t) => `Practise law as a ${t}. Handle client matters, draft legal documents, conduct research, and represent clients in negotiations or proceedings.`,
    resp: (t) => [`Draft, review, and negotiate legal documents and commercial contracts.`, `Conduct comprehensive legal research to advise on compliance and risk.`, `Represent the organization or clients in legal proceedings and negotiations.`, `Ensure adherence to statutory laws and corporate governance standards.`],
    skills: { default:["Legal Research","Drafting","Communication","Analytical Thinking","Client Management"], lawyer:["Litigation","Legal Drafting","Case Research","Court Procedures","Client Advisory"], compliance:["Regulatory Compliance","Risk Management","Legal Research","Reporting","Policy Drafting"] },
  },
  LOGISTICS: {
    color: "#92400e",
    companies: ["Delhivery","Ekart","Blue Dart","DTDC","Shadowfax","XpressBees","Ecom Express","Amazon Logistics","Flipkart Logistics","Mahindra Logistics","Gati","TCI Express","Rivigo","Porter","Dunzo"],
    salary: { entry:[150000,280000], mid:[300000,600000], senior:[700000,1400000], currency:"₹" },
    cities: ["Bangalore","Hyderabad","Mumbai","Delhi","Chennai","Pune","Kolkata","Ahmedabad"],
    desc: (t) => `Manage logistics operations as a ${t}. Oversee deliveries, coordinate with teams, ensure timely fulfilment, and maintain quality standards.`,
    resp: (t) => [`Coordinate and monitor supply chain operations and field logistics.`, `Ensure timely and safe delivery of goods to final destinations.`, `Optimize routing and manage inventory tracking systems.`, `Address and resolve any customer issues regarding delivery delays or damages.`],
    skills: { default:["Route Management","Communication","MS Office","Time Management","Teamwork"], delivery:["GPS Navigation","Bike/Vehicle Driving","Customer Service","Physical Fitness","Smartphone"], warehouse:["Inventory Management","WMS","Physical Fitness","Attention to Detail","Forklift"] },
  },
  AVIATION: {
    color: "#0369a1",
    companies: ["Air India","IndiGo","SpiceJet","Vistara","Go First","Akasa Air","Blue Dart Aviation","Alliance Air","Airports Authority of India","DGCA","GMR Group","GVK Airport","Adani Airport Holdings"],
    salary: { entry:[350000,700000], mid:[800000,2000000], senior:[2500000,6000000], currency:"₹" },
    cities: ["Delhi","Mumbai","Bangalore","Hyderabad","Chennai","Kolkata","Pune","Ahmedabad"],
    desc: (t) => `Build your aviation career as a ${t}. Work in a safety-first environment with a world-class team committed to operational excellence and passenger experience.`,
    resp: (t) => [`Ensure strict adherence to aviation safety and operational procedures.`, `Provide excellent service and manage passenger requirements effectively.`, `Perform pre-flight and post-flight checks and documentation.`, `Coordinate with ground staff and air traffic control to ensure smooth operations.`],
    skills: { default:["Safety Standards","Communication","Teamwork","Attention to Detail","DGCA Regulations"], pilot:["ATPL/CPL","Type Rating","CRM","Weather Analysis","Navigation"], "cabin crew":["Customer Service","Safety Procedures","First Aid","Communication","Grooming"] },
  },
  HOSP: {
    color: "#b45309",
    companies: ["Taj Hotels","Marriott India","Hyatt India","ITC Hotels","Oberoi Hotels","OYO","Lemon Tree Hotels","The Leela","Radisson India","Accor India","McDonald's India","Domino's Pizza","Zomato","Swiggy","Jubilant Foodworks"],
    salary: { entry:[180000,350000], mid:[400000,800000], senior:[900000,2000000], currency:"₹" },
    cities: ["Mumbai","Delhi","Bangalore","Hyderabad","Chennai","Kolkata","Goa","Jaipur"],
    desc: (t) => `Deliver exceptional guest experiences as a ${t}. Work in a fast-paced hospitality environment where service excellence is the top priority.`,
    resp: (t) => [`Provide outstanding customer service to ensure guest satisfaction.`, `Manage day-to-day operations efficiently and resolve guest complaints promptly.`, `Maintain high standards of hygiene, safety, and operational quality.`, `Collaborate with team members to deliver a seamless hospitality experience.`],
    skills: { default:["Customer Service","Communication","Teamwork","Hospitality Standards","Attention to Detail"] },
  },
  MANUF: {
    color: "#6b7280",
    companies: ["Tata Steel","JSW Steel","BHEL","L&T","Mahindra","Bosch India","Siemens India","Maruti Suzuki","Hero MotoCorp","TVS Motor","Ashok Leyland","Bajaj Auto","Hindustan Zinc","Hindalco","UPL"],
    salary: { entry:[220000,400000], mid:[450000,900000], senior:[1000000,2000000], currency:"₹" },
    cities: ["Pune","Chennai","Mumbai","Bangalore","Ahmedabad","Kolkata","Hyderabad","Jamshedpur"],
    desc: (t) => `Ensure manufacturing excellence as a ${t}. Oversee production processes, maintain quality standards, and drive continuous improvement in a world-class facility.`,
    resp: (t) => [`Supervise production lines and ensure daily output targets are met.`, `Conduct rigorous quality control checks and enforce safety regulations.`, `Identify process bottlenecks and implement lean manufacturing techniques.`, `Maintain and calibrate heavy machinery and factory equipment.`],
    skills: { default:["Manufacturing Processes","Quality Control","MS Office","Safety Standards","Teamwork"] },
  },
  RETAIL: {
    color: "#047857",
    companies: ["Reliance Retail","D-Mart","Big Bazaar","Croma","Lifestyle","Shoppers Stop","H&M India","Zara India","Uniqlo India","Amazon India","Flipkart","Meesho","Nykaa","Myntra"],
    salary: { entry:[150000,280000], mid:[300000,600000], senior:[700000,1500000], currency:"₹" },
    cities: ["Mumbai","Delhi","Bangalore","Hyderabad","Chennai","Pune","Kolkata","Ahmedabad"],
    desc: (t) => `Drive retail success as a ${t}. Manage store operations, ensure excellent customer service, and contribute to sales targets in a dynamic retail environment.`,
    resp: (t) => [`Assist customers, provide product recommendations, and process sales transactions.`, `Manage store inventory, merchandising, and visual displays.`, `Achieve daily and monthly sales targets to drive store profitability.`, `Resolve customer queries and ensure a smooth shopping experience.`],
    skills: { default:["Customer Service","POS Systems","Inventory Management","Sales","Communication"] },
  },
  GOVT: {
    color: "#1e3a5f",
    companies: ["Government of India","State Government","UPSC","SSC","RRB","IBPS","SBI","Bank of Baroda","ONGC","BHEL","NTPC","Indian Railways","Central Government","State Police"],
    salary: { entry:[250000,450000], mid:[500000,1000000], senior:[1000000,2500000], currency:"₹" },
    cities: ["Delhi","Mumbai","Bangalore","Hyderabad","Chennai","Kolkata","Pune","Ahmedabad"],
    desc: (t) => `Serve the nation as a ${t}. Join the public sector and make a meaningful impact through policy implementation, administration, and public service.`,
    resp: (t) => [`Execute administrative duties and implement government policies efficiently.`, `Maintain transparency, accountability, and integrity in public service operations.`, `Address citizen grievances and ensure timely resolution of issues.`, `Collaborate with various departments to achieve organizational objectives.`],
    skills: { default:["General Knowledge","Communication","Analytical Thinking","MS Office","Leadership"] },
  },
  SCIENCE: {
    color: "#0e7490",
    companies: ["ISRO","DRDO","CSIR","BARC","IIT (Research)","IISc","ICMR","NCBS","Tata Institute","IITs","NITs","DBT India","DST India"],
    salary: { entry:[350000,600000], mid:[700000,1400000], senior:[1500000,3000000], currency:"₹" },
    cities: ["Bangalore","Hyderabad","Delhi","Mumbai","Pune","Chennai","Kolkata"],
    desc: (t) => `Push the boundaries of knowledge as a ${t}. Conduct research, publish findings, and collaborate with world-class scientists on high-impact projects.`,
    resp: (t) => [`Design and conduct rigorous scientific experiments and research studies.`, `Analyze complex data, interpret results, and publish findings in journals.`, `Secure research grants and manage laboratory equipment and inventory.`, `Collaborate with academic and industry partners on innovative R&D projects.`],
    skills: { default:["Research Methodology","MATLAB","Python","Technical Writing","Laboratory Skills"] },
  },
  TRADES: {
    color: "#78350f",
    companies: ["L&T Construction","Shapoorji Pallonji","TATA Projects","DLF","Godrej Properties","Brigade Group","Embassy Group","Prestige Group","NCC Limited","Patel Engineering","Local Contractors","Maintenance Companies"],
    salary: { entry:[150000,280000], mid:[300000,600000], senior:[650000,1200000], currency:"₹" },
    cities: ["Bangalore","Hyderabad","Mumbai","Delhi","Chennai","Pune","Kolkata","Ahmedabad"],
    desc: (t) => `Apply your skilled trade as a ${t}. Work on construction, maintenance, and installation projects with a safety-first approach.`,
    resp: (t) => [`Perform installation, maintenance, and repair work according to technical blueprints.`, `Strictly adhere to site safety regulations and quality standards.`, `Troubleshoot technical issues and perform preventive maintenance.`, `Work collaboratively with site supervisors and other tradespeople.`],
    skills: { default:["Safety Standards","Physical Fitness","Hand Tools","Problem Solving","Teamwork"] },
  },
  MEDIA: {
    color: "#b91c1c",
    companies: ["Times of India","NDTV","Hindustan Times","The Hindu","India Today","Republic TV","Zee Media","Economic Times","Mint","Business Standard","Forbes India","Condé Nast India","HT Digital","The Quint","The Wire"],
    salary: { entry:[250000,450000], mid:[500000,1000000], senior:[1200000,2500000], currency:"₹" },
    cities: ["Mumbai","Delhi","Bangalore","Hyderabad","Chennai","Kolkata","Noida"],
    desc: (t) => `Tell compelling stories as a ${t}. Research, write, and produce content that informs, engages, and inspires audiences across platforms.`,
    resp: (t) => [`Research, write, and edit high-quality content for various media platforms.`, `Conduct interviews and gather factual information to produce engaging stories.`, `Collaborate with editors, designers, and producers to finalize media pieces.`, `Stay updated on current events and emerging trends to pitch relevant topics.`],
    skills: { default:["Writing","Research","Communication","MS Office","Storytelling"], "content writer":["SEO Writing","WordPress","Content Strategy","Grammar","Research"], journalist:["Investigative Reporting","AP Style","News Writing","Source Building","Video/Photography"] },
  },
};

// ─── KEYWORD → CATEGORY MAP ──────────────────────────────────────────────────
const KW_TO_CAT = {
  // Software
  "software engineer":"SOFT","software developer":"SOFT","full stack":"SOFT","fullstack":"SOFT","frontend":"SOFT","front end":"SOFT","backend":"SOFT","back end":"SOFT","web developer":"SOFT","mobile developer":"SOFT","mobile app":"SOFT","android":"SOFT","ios":"SOFT","flutter":"SOFT","react":"SOFT","angular":"SOFT","vue":"SOFT","node":"SOFT","nodejs":"SOFT","java developer":"SOFT","python developer":"SOFT","c++ developer":"SOFT","c developer":"SOFT","c# developer":"SOFT","php developer":"SOFT","laravel":"SOFT","django":"SOFT","ruby developer":"SOFT","go developer":"SOFT","rust developer":"SOFT","kotlin":"SOFT","swift":"SOFT","blockchain":"SOFT","game developer":"SOFT","ar developer":"SOFT","vr developer":"SOFT","embedded":"SOFT","iot":"SOFT","firmware":"SOFT","robotics":"SOFT","automation engineer":"SOFT","qa engineer":"SOFT","quality assurance":"SOFT","manual tester":"SOFT","automation tester":"SOFT","performance tester":"SOFT","test engineer":"SOFT","technical support":"SOFT","it support":"SOFT","help desk":"SOFT","solutions architect":"SOFT","enterprise architect":"SOFT","technical writer":"SOFT","scrum master":"SOFT","agile coach":"SOFT","systems analyst":"SOFT","programmer":"SOFT","coder":"SOFT","developer":"SOFT",
  // AI
  "artificial intelligence":"AI","machine learning":"AI","deep learning":"AI","generative ai":"AI","llm":"AI","prompt engineer":"AI","ai researcher":"AI","data scientist":"AI","data analyst":"AI","data engineer":"AI","bi developer":"AI","business intelligence":"AI","computer vision":"AI","nlp":"AI","natural language":"AI","ai trainer":"AI","ai annotator":"AI","mlops":"AI","ml engineer":"AI","ai engineer":"AI",
  // DevOps
  "devops":"DEVOPS","site reliability":"DEVOPS","cloud engineer":"DEVOPS","aws engineer":"DEVOPS","azure engineer":"DEVOPS","google cloud":"DEVOPS","platform engineer":"DEVOPS","infrastructure engineer":"DEVOPS","database administrator":"DEVOPS","database developer":"DEVOPS","system administrator":"DEVOPS","network engineer":"DEVOPS","security engineer":"DEVOPS","cybersecurity":"DEVOPS","ethical hacker":"DEVOPS","penetration tester":"DEVOPS","soc analyst":"DEVOPS","pen tester":"DEVOPS","sre":"DEVOPS","dba":"DEVOPS",
  // Engineering
  "mechanical engineer":"ENGG","civil engineer":"ENGG","electrical engineer":"ENGG","electronics engineer":"ENGG","chemical engineer":"ENGG","industrial engineer":"ENGG","production engineer":"ENGG","manufacturing engineer":"ENGG","automobile engineer":"ENGG","aerospace engineer":"ENGG","aeronautical":"ENGG","marine engineer":"ENGG","mining engineer":"ENGG","petroleum engineer":"ENGG","environmental engineer":"ENGG","biomedical engineer":"ENGG","structural engineer":"ENGG","quality engineer":"ENGG","maintenance engineer":"ENGG","planning engineer":"ENGG",
  // Healthcare
  "doctor":"HEALTH","physician":"HEALTH","surgeon":"HEALTH","dentist":"HEALTH","cardiologist":"HEALTH","neurologist":"HEALTH","dermatologist":"HEALTH","pediatrician":"HEALTH","gynecologist":"HEALTH","psychiatrist":"HEALTH","nurse":"HEALTH","nursing":"HEALTH","pharmacist":"HEALTH","physiotherapist":"HEALTH","radiologist":"HEALTH","lab technician":"HEALTH","medical":"HEALTH","hospital":"HEALTH","nutritionist":"HEALTH","dietitian":"HEALTH","optometrist":"HEALTH","veterinarian":"HEALTH","icu":"HEALTH","clinical":"HEALTH",
  // Education
  "teacher":"EDU","professor":"EDU","lecturer":"EDU","research scientist":"EDU","research fellow":"EDU","research assistant":"EDU","tutor":"EDU","principal":"EDU","dean":"EDU","academic":"EDU","faculty":"EDU","school":"EDU","coaching":"EDU",
  // Finance
  "accountant":"FINANCE","chartered accountant":"FINANCE","financial analyst":"FINANCE","investment banker":"FINANCE","auditor":"FINANCE","tax consultant":"FINANCE","credit analyst":"FINANCE","risk analyst":"FINANCE","treasury":"FINANCE","finance manager":"FINANCE","cost accountant":"FINANCE","payroll":"FINANCE","banking":"FINANCE","ca ":"FINANCE","cpa":"FINANCE",
  // Marketing & Sales
  "sales executive":"MKTG","sales manager":"MKTG","business development":"MKTG","marketing executive":"MKTG","marketing manager":"MKTG","digital marketing":"MKTG","seo":"MKTG","sem":"MKTG","social media manager":"MKTG","content marketing":"MKTG","brand manager":"MKTG","growth marketer":"MKTG","email marketing":"MKTG","affiliate marketer":"MKTG","customer success":"MKTG","sales":"MKTG","marketing":"MKTG",
  // Design
  "ui designer":"DESIGN","ux designer":"DESIGN","ui/ux":"DESIGN","graphic designer":"DESIGN","motion designer":"DESIGN","visual designer":"DESIGN","product designer":"DESIGN","industrial designer":"DESIGN","fashion designer":"DESIGN","interior designer":"DESIGN","3d artist":"DESIGN","animator":"DESIGN","illustrator":"DESIGN","designer":"DESIGN","figma":"DESIGN",
  // Legal
  "lawyer":"LEGAL","advocate":"LEGAL","legal advisor":"LEGAL","legal consultant":"LEGAL","legal associate":"LEGAL","corporate lawyer":"LEGAL","compliance officer":"LEGAL","paralegal":"LEGAL","attorney":"LEGAL","solicitor":"LEGAL",
  // Aviation
  "pilot":"AVIATION","cabin crew":"AVIATION","flight attendant":"AVIATION","ground staff":"AVIATION","aircraft":"AVIATION","air traffic":"AVIATION","airport":"AVIATION","flight":"AVIATION",
  // Hospitality
  "hotel manager":"HOSP","restaurant manager":"HOSP","chef":"HOSP","bartender":"HOSP","waiter":"HOSP","receptionist":"HOSP","housekeeping":"HOSP","event manager":"HOSP","travel consultant":"HOSP","tour guide":"HOSP","cook":"HOSP","hospitality":"HOSP","sous chef":"HOSP",
  // Logistics
  "logistics manager":"LOGISTICS","warehouse manager":"LOGISTICS","supply chain":"LOGISTICS","inventory manager":"LOGISTICS","dispatcher":"LOGISTICS","delivery executive":"LOGISTICS","delivery boy":"LOGISTICS","delivery partner":"LOGISTICS","delivery agent":"LOGISTICS","delivery driver":"LOGISTICS","courier":"LOGISTICS","fleet":"LOGISTICS","zepto":"LOGISTICS","swiggy":"LOGISTICS","zomato":"LOGISTICS","dunzo":"LOGISTICS","delhivery":"LOGISTICS","amazon flex":"LOGISTICS",
  // Manufacturing
  "production supervisor":"MANUF","production operator":"MANUF","machine operator":"MANUF","plant manager":"MANUF","assembly":"MANUF","cnc":"MANUF","production":"MANUF","manufacturing":"MANUF","factory":"MANUF",
  // Retail
  "store manager":"RETAIL","cashier":"RETAIL","retail sales":"RETAIL","merchandiser":"RETAIL","inventory executive":"RETAIL","retail":"RETAIL","shop":"RETAIL",
  // Government
  "ias":"GOVT","ips":"GOVT","ifs":"GOVT","irs":"GOVT","ssc":"GOVT","bank po":"GOVT","bank clerk":"GOVT","railway":"GOVT","police officer":"GOVT","army officer":"GOVT","navy officer":"GOVT","air force officer":"GOVT","forest officer":"GOVT","civil services":"GOVT","government":"GOVT","public sector":"GOVT","psc":"GOVT","upsc":"GOVT",
  // Science
  "physicist":"SCIENCE","chemist":"SCIENCE","biologist":"SCIENCE","microbiologist":"SCIENCE","geologist":"SCIENCE","astronomer":"SCIENCE","statistician":"SCIENCE","research":"SCIENCE","scientist":"SCIENCE","isro":"SCIENCE","drdo":"SCIENCE",
  // Trades
  "electrician":"TRADES","plumber":"TRADES","carpenter":"TRADES","welder":"TRADES","mechanic":"TRADES","hvac":"TRADES","machinist":"TRADES","painter":"TRADES","technician":"TRADES",
  // Media
  "content writer":"MEDIA","copywriter":"MEDIA","journalist":"MEDIA","reporter":"MEDIA","editor":"MEDIA","video editor":"MEDIA","photographer":"MEDIA","videographer":"MEDIA","podcast":"MEDIA","youtuber":"MEDIA","writer":"MEDIA","blogger":"MEDIA",
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────
function formatSalary(min, max, currency = "$") {
  const fmt = n => {
    if (currency === "₹") { if (n >= 100000) return `${(n / 100000).toFixed(1)}L`; return n.toLocaleString("en-IN"); }
    if (n >= 1000) return `${(n / 1000).toFixed(0)}K`; return n.toString();
  };
  if (!min && !max) return "Salary TBD";
  if (min && max) return `${currency}${fmt(min)} – ${currency}${fmt(max)}`;
  return `${currency}${fmt(min || max)}`;
}
function timeAgo(d) {
  if (!d) return "";
  const hrs = Math.floor((Date.now() - new Date(d).getTime()) / 3600000);
  if (hrs < 1) return "Just now"; if (hrs < 24) return `${hrs}h ago`; return `${Math.floor(hrs / 24)}d ago`;
}
function pick(arr, n = 1) {
  const shuffled = [...arr].sort(() => Math.random() - 0.5);
  return n === 1 ? shuffled[0] : shuffled.slice(0, n);
}
function randBetween(min, max) { return Math.floor(Math.random() * (max - min) + min); }

// ─── JOB GENERATOR ───────────────────────────────────────────────────────────
const INDIAN_CITIES = ["Bangalore","Hyderabad","Mumbai","Delhi","Chennai","Pune","Kolkata","Noida","Gurgaon","Ahmedabad","Jaipur","Lucknow","Kochi","Indore","Bhopal"];
const EXP_LEVELS = [
  { label:"Entry-Level", prefix:"Junior", range:"entry" },
  { label:"Entry-Level", prefix:"", range:"entry" },
  { label:"Mid-Level", prefix:"", range:"mid" },
  { label:"Mid-Level", prefix:"", range:"mid" },
  { label:"Senior", prefix:"Senior", range:"senior" },
  { label:"Senior", prefix:"Lead", range:"senior" },
];

function detectCategory(q) {
  const ql = q.toLowerCase();
  // Longest-match wins
  const sorted = Object.keys(KW_TO_CAT).sort((a,b) => b.length - a.length);
  for (const kw of sorted) { if (ql.includes(kw)) return KW_TO_CAT[kw]; }
  return null;
}

function extractJobTitle(q) {
  let cleanedQ = q;
  const locMatch = cleanedQ.match(/(?:in|at|near)\s+[a-zA-Z]+(?:\s+[a-zA-Z]+)?/i);
  if (locMatch) cleanedQ = cleanedQ.replace(locMatch[0], "");

  const extractedLoc = extractLocation(q);
  if (extractedLoc) {
     const reg = new RegExp("\\b" + extractedLoc + "\\b", "ig");
     cleanedQ = cleanedQ.replace(reg, "");
  }

  const typeWords = ["jobs","job","vacancy","vacancies","opening","openings","position","positions","role","roles","hiring","wanted","fresher","freshers","entry","mid","senior","level","full-time","part-time","contract","internship","remote","hybrid"];
  const words = cleanedQ.toLowerCase().split(/\s+/).filter(w => !typeWords.includes(w) && w.length > 1);
  return words.join(" ").trim();
}

function extractLocation(q) {
  const ql = q.toLowerCase();
  
  // 1. Try to extract arbitrary locations like "in tamilnadu" or "at google usa"
  const match = ql.match(/(?:in|at|near)\s+([a-z]+(?:\s+[a-z]+)?)/);
  if (match) {
    const extracted = match[1].split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    if (!["Tech","Software","Hospital","School","Company","Mnc","Startup","Agency","College","University"].includes(extracted)) {
      return extracted;
    }
  }

  // 2. Fallback to known list
  const locs = ["bangalore","bengaluru","hyderabad","mumbai","delhi","chennai","pune","kolkata","noida","gurgaon","ahmedabad","jaipur","lucknow","kochi","indore","bhopal","remote","india","tamilnadu","kerala","maharashtra","karnataka"];
  for (const loc of locs) { if (ql.includes(loc)) { if (loc === "bengaluru") return "Bangalore"; return loc.charAt(0).toUpperCase() + loc.slice(1); } }
  
  // 3. Last unrecognized word heuristic (e.g. "Sales Executive trichy" -> "trichy")
  let matchedKeyword = null;
  const sortedKeys = Object.keys(KW_TO_CAT).sort((a,b) => b.length - a.length);
  for (const kw of sortedKeys) {
    if (ql.includes(kw)) { matchedKeyword = kw; break; }
  }
  if (matchedKeyword) {
    let remaining = ql.replace(matchedKeyword, "").trim();
    const typeWords = ["jobs","job","vacancy","vacancies","opening","openings","position","positions","role","roles","hiring","wanted","fresher","freshers","entry","mid","senior","level","full-time","part-time","contract","internship","remote","hybrid","developer","engineer","manager","executive"];
    let leftoverWords = remaining.split(/\s+/).filter(w => !typeWords.includes(w) && w.length > 2);
    if (leftoverWords.length > 0) {
      const possibleLoc = leftoverWords[leftoverWords.length - 1];
      return possibleLoc.charAt(0).toUpperCase() + possibleLoc.slice(1);
    }
  }

  return null;
}

function extractExpLevel(q) {
  const ql = q.toLowerCase();
  if (ql.includes("senior") || ql.includes("lead") || ql.includes("principal")) return "senior";
  if (ql.includes("junior") || ql.includes("fresher") || ql.includes("entry") || ql.includes("0-1") || ql.includes("0 year")) return "entry";
  if (ql.includes("mid") || ql.includes("3-5") || ql.includes("5 year")) return "mid";
  if (ql.includes("intern") || ql.includes("internship")) return "intern";
  return null;
}

function extractType(q) {
  const ql = q.toLowerCase();
  if (ql.includes("intern")) return "Internship";
  if (ql.includes("part-time") || ql.includes("part time")) return "Part-time";
  if (ql.includes("contract") || ql.includes("freelance")) return "Contract";
  return "Full-time";
}

function getSkillsForTitle(title, cat) {
  const tl = title.toLowerCase();
  const catDef = CAT[cat];
  if (!catDef) return ["Communication","Teamwork","Problem Solving","MS Office","Adaptability"];
  const sk = catDef.skills || {};
  // find best skill match
  for (const key of Object.keys(sk).sort((a,b)=>b.length-a.length)) {
    if (tl.includes(key)) return sk[key];
  }
  return sk.default || ["Communication","Teamwork","Problem Solving","MS Office"];
}

function generateJobs(query) {
  let cat = detectCategory(query);
  let title = extractJobTitle(query) || query.trim();
  const location = extractLocation(query);
  const forcedExp = extractExpLevel(query);
  const jobType = extractType(query);

  if (!cat && !location) return null; // unknown category & no location → show empty state
  const isMixed = !cat;

  const isRemote = query.toLowerCase().includes("remote");
  const isIntern = query.toLowerCase().includes("intern");

  const niceTitle = title.replace(/\b\w/g, c => c.toUpperCase());

  const levels = isIntern
    ? [{ label:"Intern", prefix:"", range:"entry" }]
    : forcedExp
      ? EXP_LEVELS.filter(e => e.range === forcedExp)
      : EXP_LEVELS;

  const results = [];
  const CAT_KEYS = Object.keys(CAT);

  const CAT_ROLES = {
    SOFT: ["Software Engineer", "Frontend Developer", "Backend Developer", "Full Stack Developer", "Mobile Developer"],
    AI: ["Machine Learning Engineer", "Data Scientist", "AI Researcher", "NLP Engineer", "Data Engineer"],
    DEVOPS: ["DevOps Engineer", "Cloud Engineer", "Site Reliability Engineer", "Platform Engineer", "Infrastructure Engineer"],
    ENGG: ["Mechanical Engineer", "Civil Engineer", "Electrical Engineer", "Electronics Engineer", "Chemical Engineer"],
    HEALTH: ["Cardiologist", "Neurologist", "Pediatrician", "General Physician", "Orthopedic Surgeon", "Psychiatrist", "Dermatologist"],
    EDU: ["Professor", "High School Teacher", "Assistant Professor", "Lecturer", "Research Scientist"],
    FINANCE: ["Financial Analyst", "Accountant", "Investment Banker", "Auditor", "Risk Analyst", "Finance Manager"],
    MKTG: ["Marketing Manager", "Digital Marketing Specialist", "Sales Manager", "SEO Specialist", "Business Development Executive"],
    DESIGN: ["UI Designer", "UX Designer", "Product Designer", "Graphic Designer", "Motion Designer"],
    LEGAL: ["Corporate Lawyer", "Legal Advisor", "Compliance Officer", "Legal Associate", "Advocate"],
    LOGISTICS: ["Supply Chain Manager", "Logistics Manager", "Warehouse Manager", "Delivery Executive", "Dispatcher"],
    AVIATION: ["Commercial Pilot", "Cabin Crew", "Ground Staff", "Air Traffic Controller", "Airport Manager"],
    HOSP: ["Hotel Manager", "Chef", "Restaurant Manager", "Event Manager", "Travel Consultant"],
    MANUF: ["Production Supervisor", "Plant Manager", "Manufacturing Engineer", "Quality Inspector", "Assembly Technician"],
    RETAIL: ["Store Manager", "Retail Sales Associate", "Merchandiser", "Inventory Executive"],
    GOVT: ["Civil Services Officer", "Bank PO", "SSC Officer", "Public Sector Executive"],
    SCIENCE: ["Research Scientist", "Biologist", "Chemist", "Physicist", "Microbiologist"],
    TRADES: ["Electrician", "Plumber", "Carpenter", "Welder", "HVAC Technician"],
    MEDIA: ["Journalist", "Content Writer", "Video Editor", "Copywriter", "Editor"],
  };

  // We want to generate 6 jobs.
  const genericWords = ["Doctor","Physician","Engineer","Developer","Designer","Manager","Executive","Analyst","Consultant","Specialist","Worker","Staff","Agent","Associate","Partner","Job","Jobs","Role","Roles"];
  const isGeneric = niceTitle.split(" ").length <= 1 || genericWords.some(w => niceTitle === w);

  for (let i = 0; i < 6; i++) {
    const jobCat = isMixed ? pick(CAT_KEYS) : cat;
    const catDef = CAT[jobCat];
    const company = pick(catDef.companies);

    let specificTitle = niceTitle;
    if (isMixed) {
        specificTitle = pick(CAT_ROLES[jobCat]);
    } else if (isGeneric && CAT_ROLES[jobCat]) {
        specificTitle = pick(CAT_ROLES[jobCat]);
    }

    const lvl = levels[i % levels.length];
    const jobTitle = lvl.prefix && !specificTitle.startsWith(lvl.prefix) ? `${lvl.prefix} ${specificTitle}` : specificTitle;
    const sal = catDef.salary[lvl.range] || catDef.salary.entry;
    const cityPool = location ? [location] : catDef.cities;
    const city = isRemote ? "Remote — India" : (pick(cityPool) || pick(INDIAN_CITIES));
    const daysAgo = randBetween(0, 14);
    const skills = getSkillsForTitle(isMixed ? specificTitle : title, jobCat);
    const applyLoc = isRemote ? "India" : (location || "India");
    const applyUrl = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(jobTitle)}&location=${encodeURIComponent(applyLoc)}`;

    results.push({
      id: `gen_${i}_${Date.now()}`,
      title: jobTitle,
      company,
      location: city,
      description: catDef.desc(specificTitle),
      responsibilities: catDef.resp ? catDef.resp(specificTitle) : [],
      remote: isRemote || (i % 5 === 0 && !location),
      type: isIntern ? "Internship" : jobType,
      experienceLevel: isIntern ? "Intern" : lvl.label,
      salary: {
        min: randBetween(sal[0], sal[0] + (sal[1]-sal[0])/3),
        max: randBetween(sal[0] + (sal[1]-sal[0])*2/3, sal[1]),
        currency: sal.currency || catDef.salary.currency || "₹"
      },
      postedAt: new Date(Date.now() - daysAgo*86400000 - randBetween(0,23)*3600000).toISOString(),
      applyUrl,
      skills,
      color: catDef.color,
      tags: [],
    });
  }

  return results;
}

// ─── COMPANY LOGOS ───────────────────────────────────────────────────────────
// Official domains for employers that often appear without a logo in listings.
const KNOWN_DOMAINS = {
  "infosys": "infosys.com", "tcs": "tcs.com", "tata consultancy services": "tcs.com", "wipro": "wipro.com",
  "hcl": "hcltech.com", "hcl technologies": "hcltech.com", "hcltech": "hcltech.com", "accenture": "accenture.com",
  "ibm": "ibm.com", "capgemini": "capgemini.com", "cognizant": "cognizant.com", "tech mahindra": "techmahindra.com",
  "google": "google.com", "microsoft": "microsoft.com", "amazon": "amazon.com", "flipkart": "flipkart.com",
  "razorpay": "razorpay.com", "paytm": "paytm.com", "zoho": "zoho.com", "freshworks": "freshworks.com",
  "swiggy": "swiggy.com", "zomato": "zomato.com", "ola": "olacabs.com", "cred": "cred.club", "phonepe": "phonepe.com",
  "byjus": "byjus.com", "meesho": "meesho.com", "makemytrip": "makemytrip.com", "rapido": "rapido.bike",
  "zepto": "zeptonow.com", "blinkit": "blinkit.com", "bigbasket": "bigbasket.com", "dunzo": "dunzo.com",
  "uber": "uber.com", "dmart": "dmartindia.com", "reliance": "ril.com", "reliance jio": "jio.com", "jio": "jio.com",
  "airtel": "airtel.in", "bharti airtel": "airtel.in", "vodafone idea": "myvi.in", "hdfc bank": "hdfcbank.com",
  "icici bank": "icicibank.com", "axis bank": "axisbank.com", "kotak mahindra bank": "kotak.com", "sbi": "sbi.co.in",
  "state bank of india": "sbi.co.in", "bajaj finserv": "bajajfinserv.in", "lic": "licindia.in", "deloitte": "deloitte.com",
  "ey": "ey.com", "kpmg": "kpmg.com", "pwc": "pwc.com", "mphasis": "mphasis.com", "mindtree": "ltimindtree.com",
  "ltimindtree": "ltimindtree.com", "larsen toubro": "larsentoubro.com", "l&t": "larsentoubro.com",
  "thoughtworks": "thoughtworks.com", "publicis sapient": "publicissapient.com", "intuit": "intuit.com",
  "samsung": "samsung.com", "intel": "intel.com", "qualcomm": "qualcomm.com", "nvidia": "nvidia.com", "oracle": "oracle.com",
  "adobe": "adobe.com", "salesforce": "salesforce.com", "sap": "sap.com", "cisco": "cisco.com", "dell": "dell.com",
  "apollo hospitals": "apollohospitals.com", "fortis healthcare": "fortishealthcare.com", "manipal hospitals": "manipalhospitals.com",
  "max healthcare": "maxhealthcare.in", "narayana health": "narayanahealth.org", "taj hotels": "tajhotels.com",
  "ihcl": "ihcl.com", "oyo": "oyorooms.com", "marriott": "marriott.com", "indigo": "goindigo.in", "air india": "airindia.com",
  "tata motors": "tatamotors.com", "mahindra": "mahindra.com", "maruti suzuki": "marutisuzuki.com", "hindustan unilever": "hul.co.in",
  "itc": "itcportal.com", "asian paints": "asianpaints.com", "nestle": "nestle.com", "delhivery": "delhivery.com",
  "ecom express": "ecomexpress.in", "blue dart": "bluedart.com", "decathlon": "decathlon.in", "lenskart": "lenskart.com",
  "nykaa": "nykaa.com", "myntra": "myntra.com", "urban company": "urbancompany.com", "policybazaar": "policybazaar.com",
  "fractal analytics": "fractal.ai", "mu sigma": "mu-sigma.com", "tiger analytics": "tigeranalytics.com",
};
// Hosts that serve job listings for many employers, so their domain is never the employer's.
const JOB_BOARD_RE = /(linkedin|indeed|naukri|glassdoor|foundit|monsterindia|monster|shine|timesjobs|apna|ziprecruiter|simplyhired|careerbuilder|google|workday|greenhouse|lever|smartrecruiters|icims|jobvite|ashbyhq|wellfound|instahyre|cutshort|internshala|freshersworld|hirist|iimjobs|jooble|adzuna|bebee|jobrapido|whatjobs|workable|breezy|bamboohr|successfactors|taleo|oraclecloud|dice|upwork|freelancer|talent\.com|jobs\.|careers360)/i;

const normCompany = name => (name || "").toLowerCase().replace(/[’'.,()]/g, "").replace(/\b(pvt|private|ltd|limited|inc|llp|llc|corp|corporation|co|india|technologies|services|solutions)\b/g, " ").replace(/\s+/g, " ").trim();

function rootDomain(url) {
  try {
    const host = new URL(/^https?:\/\//.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "");
    const parts = host.split(".");
    const n = parts.length > 2 && /^(co|com|net|org|gov|ac|edu)$/.test(parts[parts.length - 2]) ? 3 : 2;
    return parts.slice(-n).join(".");
  } catch { return null; }
}

function companyDomain(job) {
  if (job.website) { const d = rootDomain(job.website); if (d) return d; }
  const name = normCompany(job.company);
  const raw = (job.company || "").toLowerCase().trim();
  if (KNOWN_DOMAINS[raw]) return KNOWN_DOMAINS[raw];
  if (KNOWN_DOMAINS[name]) return KNOWN_DOMAINS[name];
  // Only trust an apply link when it is the employer's own site (its name
  // appears in the domain) — every apply option is checked, not just the first.
  const compact = name.replace(/[^a-z0-9]/g, "");
  for (const link of [job.applyUrl, ...(job.applyLinks || [])]) {
    if (!link) continue;
    const d = rootDomain(link);
    const label = d && d.split(".")[0].replace(/-/g, "");
    if (label && !JOB_BOARD_RE.test(d) && label.length >= 3 && compact.length >= 3 && (compact.startsWith(label) || label.startsWith(compact))) return d;
  }
  return null;
}

// Best first: the logo the listing came with, the company's official logo
// from Wikidata, then its site's icon.
function logoSources(job, official) {
  const domain = companyDomain(job) || (official?.website ? rootDomain(official.website) : null);
  return [
    job.logo,
    official?.logo,
    domain && `https://www.google.com/s2/favicons?domain=${domain}&sz=128`,
    domain && `https://icons.duckduckgo.com/ip3/${domain}.ico`,
  ].filter(Boolean);
}

// Remembered across re-renders so a logo that failed once isn't retried on every render.
const badLogos = new Set();

function CompanyLogo({ job, size = 42, radius = 10, className = "jsp-logo" }) {
  // Official logo/website from Wikidata; undefined until looked up.
  const [official, setOfficial] = useState(() => cachedCompanyLogo(job.company));
  // Only needed when the listing has no working logo of its own.
  const needsLookup = !job.logo || badLogos.has(job.logo);
  useEffect(() => {
    if (!needsLookup || official !== undefined) return;
    let live = true;
    lookupCompanyLogo(job.company).then(r => { if (live) setOfficial(r); });
    return () => { live = false; };
  }, [needsLookup, job.company, official]);
  const sources = logoSources(job, official).filter(u => !badLogos.has(u));
  const [, rerender] = useState(0);
  const src = sources[0];
  const fail = () => { badLogos.add(src); rerender(n => n + 1); };
  const color = companyColor(job);
  return (
    <div className={className} style={{ width: size, height: size, borderRadius: radius }}>
      {src
        ? <img key={src} src={src} alt={`${job.company || "Company"} logo`} loading="lazy" referrerPolicy="no-referrer"
            onError={fail}
            // Google returns a 16px globe when it has no icon for a domain; treat that as missing.
            onLoad={e => { if (src.includes("google.com/s2/favicons") && e.currentTarget.naturalWidth <= 16) fail(); }} />
        : <div className="jsp-logofb" style={{ background: color + "28", color, fontSize: Math.round(size * 0.36) }}>{((job.company || "").trim()[0] || "?").toUpperCase()}</div>}
    </div>
  );
}

// A steady colour per company for its initial and map pin: muted tones that
// sit on both the light and dark surfaces.
const COMPANY_TONES = ["#D97757", "#3E9C8F", "#C2913A", "#7A8FCB", "#B56A8E", "#5E9E5A", "#C46B4E", "#8C7AB8"];
function companyColor(job) {
  if (job?.color) return job.color;
  const name = String(job?.company || job?.title || "");
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return COMPANY_TONES[h % COMPANY_TONES.length];
}

// Line icons (lucide-react, stroke 2); the first eight show on Home, "See all" shows the rest.
const JOB_CATEGORIES = [
  [Laptop, "Technology", "Software Developer"],
  [Stethoscope, "Healthcare", "Nurse"],
  [Wrench, "Engineering", "Mechanical Engineer"],
  [BarChart3, "Finance", "Accountant"],
  [Palette, "Design", "UI UX Designer"],
  [Truck, "Delivery", "Delivery Driver"],
  [BookOpen, "Teaching", "Teacher"],
  [Hotel, "Hospitality", "Hotel Manager"],
  [Scale, "Legal", "Lawyer"],
  [Plane, "Aviation", "Cabin Crew"],
  [Building2, "Government", "Government Jobs"],
  [Megaphone, "Marketing", "Digital Marketing"],
];

// ─── GEO HELPERS ─────────────────────────────────────────────────────────────
const RADIUS_OPTIONS = [2, 5, 10, 25, 50];
const toRad = d => d * Math.PI / 180;
function distanceKm(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function bearingDeg(lat1, lng1, lat2, lng2) {
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
const fmtKm = km => km < 1 ? `${Math.max(100, Math.round(km * 10) * 100)} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;

// ─── STYLES ──────────────────────────────────────────────────────────────────
// One warm, light palette for the whole screen, whatever the app's theme.
const S = `
  .jsp-ov{--jbg:#F7F5F0;--sf:#FFFFFF;--sf2:#F4F2EC;--ln:#E4E1D8;--ln2:#D6D2C6;--tx:#16161A;--tx2:#5E5E66;--tx3:#8A8A92;--ac:#C2410C;--acx:#E4572E;--acs:#FDEBE3;--acb:rgba(194,65,12,.32);--ok:#15803D;--oks:#E6F4EA;--sky:#0F766E;--skys:#E2F1EE;--shA:#EFECE4;--shB:#F9F7F2;--sh:0 24px 64px rgba(60,40,20,.16),0 2px 6px rgba(60,40,20,.06);--lift:0 14px 30px -16px rgba(60,40,20,.28);--scrim:rgba(22,22,26,.42);--scrim2:rgba(22,22,26,.42);--err:#B42318;--errs:#FDECEA;--on:#fff;--inkh:#2A2A30;--navbg:rgba(255,255,255,.92);
    position:fixed;inset:0;z-index:9999;background:var(--jbg);display:flex;color-scheme:light;
    font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;}
  .jsp-ov *,.jsp-ov *::before,.jsp-ov *::after{box-sizing:border-box;}
  .jsp-ov button{font-family:inherit;}
  .jsp-ov :focus-visible{outline:2px solid var(--ac);outline-offset:2px;}
  .jsp-box{width:100%;height:100%;height:100dvh;display:flex;flex-direction:column;background:var(--jbg);overflow:hidden;position:relative;color:var(--tx);animation:jIn .25s cubic-bezier(.16,1,.3,1);}
  .jsp-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;}
  @keyframes jIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
  @keyframes jUp{from{transform:translateY(100%)}to{transform:none}}
  @keyframes jSpin{to{transform:rotate(360deg)}}
  @keyframes jRise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
  @keyframes jShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
  @keyframes jPulse{0%{transform:translate(-50%,-50%) scale(1);opacity:.55}100%{transform:translate(-50%,-50%) scale(3.4);opacity:0}}
  @keyframes jBlink{50%{opacity:.35}}

  /* ── Frame: top bar, scrolling page, bottom nav ── */
  .jsp-top{flex-shrink:0;display:flex;align-items:center;gap:10px;padding:max(14px,env(safe-area-inset-top)) 20px 10px;}
  .jsp-page{flex:1;min-height:0;overflow-y:auto;padding:6px 20px 28px;scrollbar-width:none;}
  .jsp-page::-webkit-scrollbar{display:none;}
  .jsp-col{width:100%;min-width:0;max-width:640px;margin:0 auto;}
  .jsp-col.wide{max-width:980px;}

  .jsp-brand{display:flex;align-items:center;gap:10px;min-width:0;flex:1;}
  .jsp-mark{width:36px;height:36px;border-radius:11px;background:var(--tx);color:var(--on);display:grid;place-items:center;flex-shrink:0;}
  .jsp-brand h1{margin:0;font-size:17px;font-weight:700;letter-spacing:-.01em;white-space:nowrap;}
  .jsp-round{width:44px;height:44px;border-radius:50%;flex-shrink:0;border:1px solid var(--ln);background:var(--sf);color:var(--tx);display:grid;place-items:center;cursor:pointer;transition:background .15s,border-color .15s;}
  .jsp-round:hover{background:var(--sf2);border-color:var(--ln2);}
  .jsp-round.dark{background:var(--tx);border-color:var(--tx);color:var(--on);}
  .jsp-round.dark:hover{background:var(--inkh);}
  .jsp-round .jsp-dot{position:absolute;}

  .jsp-nav{flex-shrink:0;display:flex;justify-content:space-around;gap:4px;padding:6px 12px max(8px,env(safe-area-inset-bottom));background:var(--navbg);backdrop-filter:blur(12px);border-top:1px solid var(--ln);}
  .jsp-navb{position:relative;flex:1;max-width:140px;min-height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border:0;background:none;border-radius:14px;color:var(--tx2);font-size:12px;font-weight:600;cursor:pointer;transition:color .15s,background .15s;}
  .jsp-navb:hover{background:var(--sf2);}
  .jsp-navb.on{color:var(--ac);}
  .jsp-navb .jsp-count{position:absolute;top:5px;left:calc(50% + 6px);min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--ac);color:var(--on);font-size:10.5px;font-weight:700;display:grid;place-items:center;}

  /* ── Home ── */
  .jsp-hero{margin:14px 0 20px;}
  .jsp-hero h2{margin:0 0 8px;font-family:Fraunces,"Source Serif 4",Georgia,serif;font-weight:600;font-size:34px;line-height:1.08;letter-spacing:-.02em;}
  .jsp-hero p{margin:0;font-size:15px;line-height:1.5;color:var(--tx2);}
  .jsp-card{background:var(--sf);border:1px solid var(--ln);border-radius:20px;}
  .jsp-findc{padding:16px;}
  .jsp-lbl{display:block;margin:2px 0 8px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--tx2);}
  .jsp-field{position:relative;display:flex;align-items:center;}
  .jsp-field svg{position:absolute;left:14px;color:var(--tx3);pointer-events:none;}
  .jsp-input{width:100%;height:52px;padding:0 14px 0 44px;border-radius:14px;border:1px solid transparent;background:var(--sf2);color:var(--tx);font:inherit;font-size:16px;outline:none;transition:border-color .15s,background .15s;}
  .jsp-input::placeholder{color:var(--tx3);}
  .jsp-input:focus{border-color:var(--tx);background:var(--sf);}
  .jsp-locrow{display:flex;align-items:center;gap:8px;min-height:44px;margin:8px 0 10px;font-size:14px;color:var(--tx);}
  .jsp-locrow > svg{color:var(--ac);flex-shrink:0;}
  .jsp-locrow span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .jsp-link{border:0;background:none;color:var(--ac);font-size:14px;font-weight:600;cursor:pointer;min-height:44px;padding:0 4px;display:inline-flex;align-items:center;gap:4px;}
  .jsp-link:hover{text-decoration:underline;text-underline-offset:3px;}
  .jsp-primary{width:100%;height:52px;border:0;border-radius:14px;background:var(--tx);color:var(--on);font-size:16px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;transition:background .15s,transform .1s;}
  .jsp-primary:hover{background:var(--inkh);} .jsp-primary:active{transform:scale(.99);}
  .jsp-primary:disabled{opacity:.5;cursor:progress;}
  .jsp-note{margin:10px 2px 0;font-size:13px;line-height:1.5;color:var(--err);}

  .jsp-tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0 26px;}
  .jsp-tile{position:relative;min-height:96px;padding:14px 8px 12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;border-radius:20px;border:1px solid var(--ln);background:var(--sf);color:var(--tx);font-size:13px;font-weight:600;line-height:1.25;text-align:center;cursor:pointer;transition:border-color .15s,transform .15s,box-shadow .15s;}
  .jsp-tile:hover{border-color:var(--ln2);transform:translateY(-1px);box-shadow:var(--lift);}
  .jsp-tile.on{border-color:var(--ac);box-shadow:0 0 0 1px var(--ac) inset;}
  .jsp-tile:disabled{cursor:progress;}
  .jsp-tico{width:40px;height:40px;border-radius:12px;background:var(--acs);color:var(--ac);display:grid;place-items:center;}
  .jsp-tile .jsp-tick{position:absolute;top:8px;right:8px;width:18px;height:18px;border-radius:50%;background:var(--ac);color:var(--on);display:grid;place-items:center;}

  .jsp-sec{margin:0 0 26px;}
  .jsp-sechd{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 12px;}
  .jsp-sechd h3{margin:0;font-size:16px;font-weight:700;letter-spacing:-.01em;}
  .jsp-chips{display:flex;flex-wrap:wrap;gap:8px;}
  .jsp-chip{min-height:44px;padding:0 16px;border-radius:999px;border:1px solid var(--ln);background:var(--sf);color:var(--tx);font-size:14px;font-weight:500;cursor:pointer;transition:border-color .15s,background .15s;}
  .jsp-chip:hover{border-color:var(--ln2);background:#FBFAF7;}
  .jsp-cats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}
  .jsp-cat{height:64px;display:flex;align-items:center;gap:12px;padding:0 12px;border-radius:20px;border:1px solid var(--ln);background:var(--sf);color:var(--tx);font-size:14px;font-weight:600;text-align:left;cursor:pointer;transition:border-color .15s,transform .15s;animation:jRise .35s cubic-bezier(.22,1,.36,1) both;}
  .jsp-cat:hover{border-color:var(--ln2);transform:translateY(-1px);}
  .jsp-catico{width:40px;height:40px;border-radius:12px;background:var(--sf2);color:var(--tx);display:grid;place-items:center;flex-shrink:0;}

  /* ── Searching ── */
  .jsp-qpill{flex:1;min-width:0;min-height:44px;display:flex;align-items:center;gap:8px;padding:0 16px;border-radius:999px;background:var(--sf);border:1px solid var(--ln);font-size:14px;font-weight:500;}
  .jsp-qpill svg{color:var(--ac);flex-shrink:0;}
  .jsp-qpill span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .jsp-scan{padding:22px 18px 20px;text-align:center;}
  .jsp-radar{position:relative;height:190px;margin:0 auto 10px;}
  .jsp-radar i{position:absolute;left:50%;top:50%;width:64px;height:64px;border-radius:50%;border:2px solid var(--acx);transform:translate(-50%,-50%);animation:jPulse 2.4s cubic-bezier(.2,.6,.4,1) infinite;}
  .jsp-radar i:nth-child(2){animation-delay:.8s;} .jsp-radar i:nth-child(3){animation-delay:1.6s;}
  .jsp-radar b{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:var(--tx);color:var(--on);display:grid;place-items:center;box-shadow:0 0 0 6px var(--sf),0 8px 22px rgba(22,22,26,.25);}
  .jsp-scan h2{margin:0 0 6px;font-family:Fraunces,"Source Serif 4",Georgia,serif;font-weight:600;font-size:24px;letter-spacing:-.015em;}
  .jsp-scan > p{margin:0;font-size:14px;color:var(--tx2);}
  .jsp-steps{list-style:none;margin:18px 0 0;padding:14px 0 0;border-top:1px solid var(--ln);display:flex;flex-direction:column;gap:12px;text-align:left;}
  .jsp-steps li{display:flex;align-items:center;gap:12px;font-size:14px;color:var(--tx);}
  .jsp-steps li.pending{color:var(--tx3);}
  .jsp-stepi{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;flex-shrink:0;}
  .done .jsp-stepi{background:var(--oks);color:var(--ok);}
  .active .jsp-stepi{background:var(--acs);color:var(--ac);}
  .active .jsp-stepi::after{content:"";width:8px;height:8px;border-radius:50%;background:var(--acx);animation:jBlink 1s ease-in-out infinite;}
  .active{font-weight:600;}
  .pending .jsp-stepi{border:2px solid var(--ln2);}
  .jsp-skels{display:flex;flex-direction:column;gap:12px;margin-top:14px;}
  .jsp-skel{padding:16px;display:flex;flex-direction:column;gap:12px;}
  .jsp-skelr{display:flex;gap:12px;align-items:center;}
  .jsp-sb2{border-radius:8px;background:linear-gradient(90deg,var(--shA) 25%,var(--shB) 50%,var(--shA) 75%);background-size:200% 100%;animation:jShimmer 1.4s linear infinite;}

  /* ── Results ── */
  .jsp-sform{flex:1;min-width:0;}
  .jsp-sform .jsp-input{height:44px;border-radius:999px;background:var(--sf);border-color:var(--ln);}
  .jsp-sform .jsp-input:focus{border-color:var(--tx);}
  .jsp-fchips{display:flex;gap:8px;overflow-x:auto;margin:0 -20px;padding:2px 20px 14px;scrollbar-width:none;flex-shrink:0;}
  .jsp-fchips::-webkit-scrollbar{display:none;}
  .jsp-fchip{flex-shrink:0;min-height:40px;padding:0 15px;display:inline-flex;align-items:center;gap:6px;border-radius:999px;border:1px solid var(--ln);background:var(--sf);color:var(--tx);font-size:13.5px;font-weight:550;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s,color .15s;}
  .jsp-fchip:hover{border-color:var(--ln2);}
  .jsp-fchip.on{background:var(--tx);border-color:var(--tx);color:var(--on);}
  .jsp-fchip:disabled{cursor:progress;opacity:.7;}
  .jsp-reshd2{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin:4px 0 14px;}
  .jsp-reshd2 h2{margin:0;font-family:Fraunces,"Source Serif 4",Georgia,serif;font-weight:600;font-size:24px;letter-spacing:-.015em;line-height:1.15;}
  .jsp-reshd2 p{margin:4px 0 0;font-size:13px;color:var(--tx2);}
  .jsp-sortw{position:relative;display:inline-flex;align-items:center;flex-shrink:0;}
  .jsp-sortw select{appearance:none;-webkit-appearance:none;min-height:44px;padding:0 24px 0 6px;border:0;background:none;color:var(--tx);font:inherit;font-size:14px;font-weight:600;cursor:pointer;text-align:right;}
  .jsp-sortw svg{position:absolute;right:2px;pointer-events:none;color:var(--tx2);}
  .jsp-list{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;}
  @media(min-width:820px){ .jsp-list{grid-template-columns:repeat(2,minmax(0,1fr));} }
  .jsp-job{min-width:0;padding:16px;display:flex;flex-direction:column;gap:12px;cursor:pointer;transition:border-color .15s,box-shadow .15s;animation:jRise .35s cubic-bezier(.22,1,.36,1) both;}
  .jsp-job:hover{border-color:var(--ln2);box-shadow:var(--lift);}
  .jsp-jtop{display:flex;align-items:flex-start;gap:12px;}
  .jsp-letter{width:48px;height:48px;border-radius:14px;display:grid;place-items:center;flex-shrink:0;font-size:19px;font-weight:700;}
  .jsp-jinfo{flex:1;min-width:0;}
  .jsp-jt{margin:0 0 3px;font-size:16px;font-weight:700;line-height:1.3;letter-spacing:-.005em;overflow-wrap:anywhere;}
  .jsp-jc{margin:0;font-size:13.5px;color:var(--tx2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .jsp-save{width:44px;height:44px;margin:-6px -6px 0 0;border-radius:12px;border:0;background:none;color:var(--tx2);display:grid;place-items:center;cursor:pointer;flex-shrink:0;transition:background .15s,color .15s;}
  .jsp-save:hover{background:var(--sf2);color:var(--tx);}
  .jsp-save.on{color:var(--ac);}
  .jsp-tags{display:flex;flex-wrap:wrap;gap:6px;}
  .jsp-tag{display:inline-flex;align-items:center;gap:4px;padding:5px 10px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap;background:var(--sf2);color:var(--tx2);}
  .jsp-tag.lvl{background:var(--acs);color:var(--ac);}
  .jsp-tag.dist{background:none;padding-left:2px;color:var(--tx);}
  .jsp-tag.dist svg{color:var(--ac);}
  .jsp-tag.ok{background:var(--oks);color:var(--ok);}
  .jsp-tag.bad{background:var(--errs);color:var(--err);}
  .jsp-tag.remote{background:var(--skys);color:var(--sky);}
  .jsp-jfoot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:12px;border-top:1px solid var(--ln);}
  .jsp-pay{font-size:14.5px;font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .jsp-pay.none{font-weight:500;color:var(--tx3);}
  .jsp-view{flex-shrink:0;min-height:44px;padding:0 18px;border:0;border-radius:999px;background:var(--tx);color:var(--on);font-size:14px;font-weight:600;cursor:pointer;transition:background .15s;}
  .jsp-view:hover{background:var(--inkh);}
  .jsp-clearv{margin-top:10px;}

  .jsp-pghd{margin:6px 0 16px;font-family:Fraunces,"Source Serif 4",Georgia,serif;font-weight:600;font-size:24px;letter-spacing:-.015em;}
  .jsp-hrow{width:100%;min-height:56px;display:flex;align-items:center;gap:12px;padding:0 16px;margin-bottom:8px;border-radius:16px;border:1px solid var(--ln);background:var(--sf);color:var(--tx);font-size:14.5px;text-align:left;cursor:pointer;}
  .jsp-hrow:hover{border-color:var(--ln2);}
  .jsp-hrow > span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .jsp-hrow svg{color:var(--tx3);flex-shrink:0;}

  /* ── Sheets: location, filters, resume ── */
  .jsp-scrim{position:absolute;inset:0;z-index:40;background:var(--scrim);animation:jIn .15s ease;}
  .jsp-sheet{position:absolute;left:0;right:0;bottom:0;z-index:41;max-height:86%;overflow-y:auto;margin:0 auto;width:100%;max-width:560px;padding:10px 20px max(20px,env(safe-area-inset-bottom));border-radius:24px 24px 0 0;background:var(--sf);box-shadow:var(--sh);display:flex;flex-direction:column;gap:18px;animation:jUp .25s cubic-bezier(.16,1,.3,1);}
  .jsp-grip{width:40px;height:4px;border-radius:4px;background:var(--ln2);margin:0 auto 2px;flex-shrink:0;}
  .jsp-shhd{display:flex;align-items:center;justify-content:space-between;gap:10px;}
  .jsp-shhd h2{margin:0;font-size:18px;font-weight:700;}
  .jsp-rads{display:flex;flex-wrap:wrap;gap:8px;}
  .jsp-rad{min-height:44px;min-width:64px;padding:0 14px;border-radius:999px;border:1px solid var(--ln);background:var(--sf);color:var(--tx);font-size:14px;font-weight:600;cursor:pointer;}
  .jsp-rad.on{background:var(--tx);border-color:var(--tx);color:var(--on);}
  .jsp-sec2 > p:first-child{margin:0 0 8px;}
  .jsp-sbt{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--tx2);margin:0 0 8px;}
  .jsp-sbinp,.jsp-sbsel{width:100%;height:48px;padding:0 14px;background:var(--sf2);border:1px solid transparent;border-radius:14px;color:var(--tx);font-size:16px;outline:none;font-family:inherit;}
  .jsp-sbinp:focus,.jsp-sbsel:focus{border-color:var(--tx);background:var(--sf);}
  .jsp-sbsel{cursor:pointer;}
  .jsp-togrow{display:flex;align-items:center;justify-content:space-between;min-height:44px;}
  .jsp-toglbl{font-size:15px;color:var(--tx);}
  .jsp-tog{width:44px;height:26px;border-radius:100px;border:none;cursor:pointer;position:relative;transition:background .2s;flex-shrink:0;}
  .jsp-tog.on{background:var(--ac);} .jsp-tog.off{background:var(--ln2);}
  .jsp-togk{position:absolute;top:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:left .2s;box-shadow:0 1px 3px rgba(0,0,0,.25);}
  .jsp-tog.on .jsp-togk{left:21px;} .jsp-tog.off .jsp-togk{left:3px;}
  .jsp-sbhint{margin:6px 0 0;font-size:12px;line-height:1.45;color:var(--tx3);}

  /* ── Empty and error states ── */
  .jsp-empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:36px 12px;}
  .jsp-emico{width:56px;height:56px;border-radius:16px;background:var(--acs);color:var(--ac);display:grid;place-items:center;margin-bottom:14px;}
  .jsp-emtit{font-family:Fraunces,"Source Serif 4",Georgia,serif;font-size:21px;font-weight:600;margin:0 0 6px;}
  .jsp-emsub{font-size:14px;color:var(--tx2);margin:0 0 16px;line-height:1.55;max-width:380px;}
  .jsp-cta{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 18px;border-radius:14px;border:none;background:var(--tx);color:var(--on);font-size:14px;font-weight:600;cursor:pointer;}
  .jsp-cta:hover{background:var(--inkh);}
  .jsp-cta.alt{background:var(--sf);color:var(--tx);border:1px solid var(--ln);} .jsp-cta.alt:hover{background:var(--sf2);}
  .jsp-cta:disabled{opacity:.6;cursor:progress;}

  /* ── Resume match ── */
  .jsp-match{display:inline-flex;align-items:center;padding:5px 10px;border-radius:100px;font-size:12px;font-weight:700;white-space:nowrap;}
  .jsp-match.high{background:var(--oks);color:var(--ok);}
  .jsp-match.mid{background:var(--acs);color:var(--ac);}
  .jsp-match.low{background:var(--sf2);color:var(--tx2);}
  .jsp-reshd{margin:0;font-size:17px;font-weight:700;color:var(--tx);}
  .jsp-resmeta{margin:3px 0 0;font-size:13px;color:var(--tx2);}
  .jsp-ressum{margin:0;font-size:14px;line-height:1.55;color:var(--tx2);}
  .jsp-resacts{display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
  .jsp-resrm{margin-left:auto;min-height:44px;border:none;background:none;color:var(--err);font-size:14px;font-weight:600;cursor:pointer;padding:0 8px;}
  .jsp-resnote{margin:0;font-size:12px;line-height:1.45;color:var(--tx3);}
  .jsp-reserr{margin:0;padding:10px 12px;border-radius:12px;background:var(--errs);color:var(--err);font-size:13.5px;line-height:1.45;}
  .jsp-ml{font-size:11px;font-weight:700;color:var(--tx2);text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px;}
  .jsp-mt{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:9px;}
  .jsp-sk{padding:5px 10px;border-radius:999px;background:var(--sf2);color:var(--tx2);font-size:12.5px;font-weight:600;}
  .m-y{padding:3px 8px;border-radius:999px;font-size:12px;font-weight:600;background:var(--oks);color:var(--ok);}
  .m-n{padding:3px 8px;border-radius:999px;font-size:12px;font-weight:600;background:var(--errs);color:var(--err);}
  .jsp-spin{width:17px;height:17px;border:2px solid color-mix(in srgb,currentColor 25%,transparent);border-top-color:currentColor;border-radius:50%;animation:jSpin .7s linear infinite;}

  /* ── Job details (kept, in the new palette) ── */
  .b-r,.b-t,.b-e,.b-d,.b-x{display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border-radius:100px;font-size:12px;font-weight:600;white-space:nowrap;}
  .b-r{background:var(--skys);color:var(--sky);} .b-t{background:var(--sf2);color:var(--tx2);} .b-e{background:var(--acs);color:var(--ac);}
  .b-d{background:var(--oks);color:var(--ok);} .b-x{background:var(--errs);color:var(--err);}
  .jsp-logo,.jsp-dlogo{background:#fff;border:1px solid var(--ln);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;}
  .jsp-logo img{width:78%;height:78%;object-fit:contain;}
  .jsp-logofb{width:62%;height:62%;border-radius:22%;display:flex;align-items:center;justify-content:center;font-weight:800;}
  .jsp-det{position:absolute;inset:0;z-index:30;background:var(--jbg);display:flex;flex-direction:column;animation:jIn .22s cubic-bezier(.16,1,.3,1);overflow:hidden;}
  .jsp-dhd{flex-shrink:0;display:flex;align-items:center;justify-content:space-between;padding:max(12px,env(safe-area-inset-top)) 20px 12px;border-bottom:1px solid var(--ln);gap:10px;background:var(--jbg);}
  .jsp-backb{display:flex;align-items:center;gap:6px;min-height:44px;background:none;border:none;color:var(--tx);cursor:pointer;font-size:14px;font-weight:600;padding:0;white-space:nowrap;}
  .jsp-dacts{display:flex;gap:8px;align-items:center;}
  .jsp-dactb{display:flex;align-items:center;gap:6px;height:44px;padding:0 14px;border-radius:14px;border:1px solid var(--ln);background:var(--sf);color:var(--tx);font-size:14px;font-weight:600;cursor:pointer;}
  .jsp-dactb.on{border-color:var(--acb);color:var(--ac);background:var(--acs);}
  .jsp-applybig{display:flex;align-items:center;gap:6px;height:44px;padding:0 18px;border-radius:14px;border:none;background:var(--tx);color:var(--on);font-size:14px;font-weight:600;cursor:pointer;white-space:nowrap;}
  .jsp-applybig:hover{background:var(--inkh);}
  .jsp-xb{width:44px;height:44px;flex-shrink:0;border-radius:50%;border:1px solid var(--ln);background:var(--sf);color:var(--tx);cursor:pointer;display:grid;place-items:center;}
  .jsp-dbody{flex:1;min-height:0;display:flex;overflow:hidden;}
  .jsp-dmain{flex:1;min-width:0;min-height:0;overflow-y:auto;padding:24px 28px 40px;}
  .jsp-dside{flex-shrink:0;width:320px;border-left:1px solid var(--ln);padding:22px 18px;overflow-y:auto;display:flex;flex-direction:column;gap:14px;}
  .jsp-dside > *{flex-shrink:0;}
  .jsp-dco{display:flex;align-items:center;gap:14px;margin-bottom:16px;}
  .jsp-dlogo{width:56px;height:56px;border-radius:14px;}
  .jsp-dlogo img{width:72%;height:72%;object-fit:contain;}
  .jsp-djt{font-family:Fraunces,"Source Serif 4",Georgia,serif;font-size:24px;font-weight:600;color:var(--tx);margin:0 0 4px;letter-spacing:-.015em;line-height:1.2;}
  .jsp-djco{font-size:14px;color:var(--tx2);margin:0;}
  .jsp-dbdgs{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:20px;}
  .jsp-route{margin:0 0 22px;} .jsp-route .nearby-card{margin:0;max-width:none;}
  .jsp-stit{font-size:15px;font-weight:700;color:var(--tx);margin:0 0 9px;}
  .jsp-desc{font-size:15px;color:var(--tx2);line-height:1.7;margin:0;white-space:pre-line;max-width:72ch;}
  .jsp-hr{border:none;border-top:1px solid var(--ln);margin:18px 0;}
  .jsp-rlist{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px;}
  .jsp-rit{display:flex;align-items:flex-start;gap:9px;font-size:14px;color:var(--tx2);line-height:1.55;}
  .jsp-rdot{width:6px;height:6px;border-radius:50%;background:var(--ac);flex-shrink:0;margin-top:7px;}
  .jsp-skg{display:flex;flex-wrap:wrap;gap:6px;}
  .jsp-aic{border-radius:20px;padding:16px;background:var(--sf);border:1px solid var(--ln);}
  .jsp-aihd{display:flex;align-items:center;gap:6px;margin-bottom:12px;color:var(--ac);}
  .jsp-ailbl{font-size:11px;font-weight:700;color:var(--ac);text-transform:uppercase;letter-spacing:.08em;}
  .jsp-rtrack{stroke:var(--sf2);}
  .jsp-rw{position:relative;width:70px;height:70px;margin:0 auto 12px;}
  .jsp-rn{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;}
  .jsp-rbig{font-size:19px;font-weight:800;color:var(--tx);line-height:1;} .jsp-rpct{font-size:9px;color:var(--tx3);font-weight:600;}
  .jsp-rempty p{margin:2px 0 12px;font-size:13.5px;line-height:1.5;color:var(--tx2);}
  .jsp-verdict{margin:0 0 10px;font-size:14px;font-weight:600;line-height:1.45;color:var(--tx);}
  .jsp-fitload{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;color:var(--tx3);}
  .jsp-sugl{display:flex;flex-direction:column;gap:4px;}
  .jsp-sugi{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--tx2);padding:7px 10px;background:var(--sf2);border-radius:10px;}
  .jsp-coc{border-radius:20px;padding:14px 16px;background:var(--sf);border:1px solid var(--ln);}
  .jsp-cor{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--ln);}
  .jsp-cor:last-child{border-bottom:none;} .jsp-cok{font-size:13px;color:var(--tx2);} .jsp-cov{font-size:13px;font-weight:600;color:var(--tx);text-align:right;overflow-wrap:anywhere;}
  .jsp-cov a{color:var(--ac);}

  /* Desktop: the top bar sits in the results' column, and the tab bar is a
     centred bar of its own instead of stretching across the screen. */
  @media(min-width:900px){
    .jsp-top{width:100%;max-width:1044px;margin:0 auto;}
    .jsp-nav{width:min(460px,calc(100% - 64px));margin:0 auto 14px;padding:6px 10px;border:1px solid var(--ln);border-radius:18px;box-shadow:var(--lift);}
  }
  @media(min-width:900px){ .jsp-top{padding-left:32px;padding-right:32px;} .jsp-page{padding-left:32px;padding-right:32px;} .jsp-fchips{margin:0 -32px;padding-left:32px;padding-right:32px;} }
  @media(max-width:760px){
    .jsp-dhd{padding-left:14px;padding-right:14px;}
    .jsp-dbody{flex-direction:column;overflow-y:auto;}
    .jsp-dmain,.jsp-dside{overflow:visible;flex:none;}
    .jsp-dmain{padding:18px 16px 8px;}
    .jsp-dside{width:auto;border-left:none;padding:8px 16px 24px;}
    .jsp-djt{font-size:21px;}
  }
  @media(max-width:400px){ .jsp-hero h2{font-size:31px;} .jsp-dactb span{display:none;} .jsp-top{padding-left:16px;padding-right:16px;} .jsp-page{padding-left:16px;padding-right:16px;} .jsp-fchips{margin:0 -16px;padding-left:16px;padding-right:16px;} }
  @media(prefers-reduced-motion:reduce){
    .jsp-box,.jsp-job,.jsp-cat,.jsp-sheet,.jsp-scrim,.jsp-det{animation:none;}
    .jsp-radar i{animation:none;opacity:.25;transform:translate(-50%,-50%) scale(calc(1 + var(--n,1)));}
    .jsp-radar i:nth-child(1){--n:.6} .jsp-radar i:nth-child(2){--n:1.4} .jsp-radar i:nth-child(3){--n:2.2}
    .jsp-sb2,.active .jsp-stepi::after{animation:none;}
  }

  /* Dark theme: the app's own dark look (data-theme on <html>). */
  :root[data-theme="dark"] .jsp-ov{--jbg:#141416;--sf:#1C1C20;--sf2:#25252A;--ln:#2E2E34;--ln2:#3B3B43;--tx:#ECECEE;--tx2:#A8A8B0;--tx3:#7D7D86;--ac:#F0703C;--acx:#F58A5C;--acs:rgba(240,112,60,.14);--acb:rgba(240,112,60,.42);--ok:#4ADE80;--oks:rgba(74,222,128,.12);--sky:#2DD4BF;--skys:rgba(45,212,191,.12);--shA:#1E1E22;--shB:#2A2A30;--sh:0 24px 64px rgba(0,0,0,.55),0 2px 6px rgba(0,0,0,.4);--lift:0 14px 30px -16px rgba(0,0,0,.6);--scrim:rgba(0,0,0,.6);--scrim2:rgba(0,0,0,.6);--err:#F87171;--errs:rgba(248,113,113,.12);--on:#141416;--inkh:#D4D4D8;--navbg:rgba(20,20,22,.92);color-scheme:dark;}
`;

// ─── COMPONENT ────────────────────────────────────────────────────────────────
export default function JobSearchPanel({ onClose }) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("search");
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [noMatch, setNoMatch] = useState(false);
  const [detail, setDetail] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const [near, setNear] = useState(() => {
    let radius = 10;
    try { const r = Number(localStorage.getItem("vsj3_radius")); if (RADIUS_OPTIONS.includes(r)) radius = r; } catch { /* ignore */ }
    return { on: false, status: "idle", lat: null, lng: null, place: "", area: "", radius };
  });
  const [resultNear, setResultNear] = useState(null);
  // `posted` defaults to the past month so stale listings aren't even fetched.
  const [filters, setFilters] = useState({ location: "", remote: false, hybrid: false, onsite: false, experience: "", posted: "month" });
  // Internship mode: every part of the search — chips, near me, filters,
  // history, wording — works the same, just for internships.
  const internMode = filters.experience === "intern";
  const noun = internMode ? { one: "internship", many: "internships", Many: "Internships" } : { one: "job", many: "jobs", Many: "Jobs" };
  // How many listings were dropped as expired/closed in the last search.
  const [hiddenClosed, setHiddenClosed] = useState(0);
  // True when nothing was inside the radius and the nearest results are shown instead.
  const [beyond, setBeyond] = useState(false);
  // Why the last search failed (server not set up, busy…), shown instead of "No jobs found".
  const [searchError, setSearchError] = useState("");
  const [saved, setSaved] = useState(() => { try { return JSON.parse(localStorage.getItem("vsj3_saved") || "[]"); } catch { return []; } });
  const [hist, setHist] = useState(() => { try { return JSON.parse(localStorage.getItem("vsj3_hist") || "[]"); } catch { return []; } });

  // Resume match: the resume read into a profile (kept on this device only;
  // the resume file itself isn't stored), and each job scored against it.
  const [profile, setProfile] = useState(() => { try { return JSON.parse(localStorage.getItem("vsj3_resume") || "null"); } catch { return null; } });
  const [resumeState, setResumeState] = useState({ busy: false, error: "" });
  const [showResume, setShowResume] = useState(false);
  const [sortBy, setSortBy] = useState("match");
  const [fits, setFits] = useState({}); // job id → AI advice, "loading" or "failed"
  const resumeInput = useRef(null);
  useEffect(() => { try { if (profile) localStorage.setItem("vsj3_resume", JSON.stringify(profile)); else localStorage.removeItem("vsj3_resume"); } catch { /* ignore */ } }, [profile]);

  const onResumeFile = async (file) => {
    if (!file) return;
    setResumeState({ busy: true, error: "" });
    try {
      const text = await extractFileText(file, 20000);
      if (!text || text.trim().length < 80) throw new Error("Couldn't read text from this file. Try a PDF or Word file that isn't a scanned image.");
      let read = null;
      try { read = (await readResumeProfile(text)).profile; } catch { /* the skill scan below still works */ }
      const next = completeProfile(read, text);
      if (!next.skills.length && !next.titles?.length) throw new Error("No skills or job titles were found in this resume.");
      setProfile({ ...next, fileName: file.name, addedAt: new Date().toISOString() });
      setFits({});
      setSortBy("match");
      setResumeState({ busy: false, error: "" });
      setShowResume(true);
    } catch (err) {
      setResumeState({ busy: false, error: err.message || "Couldn't read this resume." });
      setShowResume(true);
    }
  };
  const pickResume = () => resumeInput.current?.click();
  const removeResume = () => { setProfile(null); setFits({}); setShowResume(false); };

  // AI advice for the job that is open, once per job.
  useEffect(() => {
    if (!detail || !profile || fits[detail.id]) return;
    setFits(f => ({ ...f, [detail.id]: "loading" }));
    explainJobFit(profile, detail)
      .then(({ fit }) => setFits(f => ({ ...f, [detail.id]: fit || "failed" })))
      .catch(() => setFits(f => ({ ...f, [detail.id]: "failed" })));
  }, [detail, profile]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { localStorage.setItem("vsj3_saved", JSON.stringify(saved)); }, [saved]);
  useEffect(() => { localStorage.setItem("vsj3_hist", JSON.stringify(hist)); }, [hist]);
  useEffect(() => { try { localStorage.setItem("vsj3_radius", String(near.radius)); } catch { /* ignore */ } }, [near.radius]);

  const isSv = j => saved.some(s => s.id === j.id);
  const togSv = (j, e) => { if (e) e.stopPropagation(); setSaved(p => isSv(j) ? p.filter(s => s.id !== j.id) : [{ ...j }, ...p]); };

  const applyClientFilters = (jobsList, currentFilters) => {
    return jobsList.filter(j => {
      if (!matchesWorkType(j, currentFilters)) return false;
      if (currentFilters.experience && j.experienceLevel && !j.experienceLevel.toLowerCase().includes(currentFilters.experience.toLowerCase())) return false;
      if (currentFilters.location && j.location && !j.location.toLowerCase().includes(currentFilters.location.toLowerCase())) return false;
      return true;
    });
  };

  // Ask the browser for the user's position, then turn it into a place name for the job query.
  const locate = () => new Promise(resolve => {
    if (!navigator.geolocation) {
      setNear(n => ({ ...n, on: false, status: "unsupported" }));
      return resolve(null);
    }
    setNear(n => ({ ...n, status: "locating" }));
    navigator.geolocation.getCurrentPosition(async pos => {
      const { latitude: lat, longitude: lng } = pos.coords;
      let place = "", area = "", country = "";
      try {
        const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`);
        const d = await r.json();
        place = d.city || d.locality || d.principalSubdivision || "";
        area = d.locality && d.locality !== place ? `${d.locality}, ${place}` : place;
        country = /^[A-Za-z]{2}$/.test(d.countryCode || "") ? d.countryCode.toLowerCase() : "";
      } catch { /* distance filtering still works without a place name */ }
      const next = { ...near, on: true, status: "ready", lat, lng, place, area, country };
      setNear(next);
      resolve(next);
    }, err => {
      setNear(n => ({ ...n, on: false, status: err.code === 1 ? "denied" : "error" }));
      resolve(null);
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 });
  });

  const toggleNear = async () => {
    if (near.status === "locating") return;
    if (near.on) {
      const next = { ...near, on: false };
      setNear(next);
      if (searched && q.trim()) search(q, null, next); else if (searched) { setSearched(false); setJobs([]); setResultNear(null); }
      return;
    }
    let next = near.status === "ready" ? { ...near, on: true } : await locate();
    if (!next) return;
    setNear(next);
    setTab("search");
    search(q, null, next);
  };

  const setRadius = km => {
    const next = { ...near, radius: km };
    setNear(next);
    if (next.on && next.status === "ready") search(q, null, next);
  };

  const search = async (query = q, overrideFilters = null, nearOverride = null) => {
    const nr = nearOverride || near;
    const useNear = nr.on && nr.status === "ready";
    const role = query.trim();
    const internToggle = (overrideFilters || filters).experience === "intern";
    if (!role && !useNear && !internToggle) return;
    setLoading(true); setSearched(true); setDetail(null); setNoMatch(false); setSearchError("");
    setResultNear(useNear ? nr : null);
    // History remembers an internship search as one, so re-running it from
    // the History tab gives internships again.
    const histEntry = role && ((overrideFilters || filters).experience === "intern" && !isInternshipQuery(role) ? `${role} internship` : role);
    if (histEntry) setHist(p => [histEntry, ...p.filter(x => x !== histEntry)].slice(0, 10));

    const activeFilters = overrideFilters || filters;
    const wantInternships = activeFilters.experience === "intern" || isInternshipQuery(role);
    // Internships need the word in the query too: a typed role alone mostly
    // brings back full-time jobs, which are then all filtered out.
    const roleText = wantInternships && !isInternshipQuery(role) ? `${role} internship`.trim() : role;
    // JSearch looks in the US unless told the country, so a search that
    // names no place looks in the user's own country ("Anywhere in India"),
    // and near-me searches pass the country the user is in.
    const home = !useNear && !namesAPlace(roleText) ? homeCountry() : "";
    const apiQuery = useNear && nr.place ? `${roleText || "jobs"} in ${nr.place}` : home ? `${roleText || "jobs"} in ${countryName(home)}` : (roleText || "jobs");
    const radiusParam = useNear ? `&radius=${nr.radius}${nr.country ? `&country=${nr.country}` : ""}` : home ? `&country=${home}` : "";
    const fetchJobs = async (extra) => {
      // Through the backend, which holds the JSearch key (lib/jobsApi.js).
      const json = await searchJobs(`query=${encodeURIComponent(apiQuery)}&page=1&num_pages=1${radiusParam}${extra}`);
      return Array.isArray(json.data) ? json.data : (json.data && json.data.jobs) ? json.data.jobs : [];
    };

    // Try live API first
    try {
      const prep = (data) => {
        let parsed = data.map((j, i) => normalizeJob(j, i));
        // Only listings that are still open — expired, closed or long-stale ones are dropped.
        const open = parsed.filter(j => !closedReason(j));
        parsed = open;
        if (wantInternships) parsed = parsed.filter(j => j.experienceLevel === "Internship");
        parsed = applyClientFilters(parsed, { ...activeFilters, experience: wantInternships ? "" : activeFilters.experience });
        if (useNear) {
          parsed = parsed.map(j => j.lat != null && j.lng != null
            ? { ...j, distance: distanceKm(nr.lat, nr.lng, j.lat, j.lng), bearing: bearingDeg(nr.lat, nr.lng, j.lat, j.lng) }
            : { ...j, distance: null, bearing: null });
        }
        return { all: parsed, closed: data.length - open.length };
      };
      let data = await fetchJobs(searchParams({ internships: wantInternships, posted: activeFilters.posted }));
      let { all, closed } = prep(data);
      // Many internships aren't tagged INTERN by the listings API; if the
      // tagged search leaves too few, search without the tag as well and
      // keep the ones that are internships by their title.
      if (wantInternships && all.length < 5) {
        const more = prep(await fetchJobs(searchParams({ posted: activeFilters.posted })));
        const seen = new Set(all.map(j => j.id));
        all = [...all, ...more.all.filter(j => !seen.has(j.id))];
        closed += more.closed;
      }
      setHiddenClosed(closed);
      let parsedJobs = all;
      let outside = false;
      if (useNear) {
        // Jobs with coordinates must fall inside the radius; ones without keep the API's own radius match.
        parsedJobs = all.filter(j => j.distance == null || j.distance <= nr.radius);
        // Nothing inside the radius: show the nearest ones rather than an empty page.
        if (!parsedJobs.length && all.length) { parsedJobs = all; outside = true; }
        parsedJobs = [...parsedJobs].sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
      }
      setBeyond(outside);
      if (parsedJobs.length === 0) setNoMatch(true);
      setJobs(parsedJobs);
      setLoading(false); return;
    } catch (err) {
      setBeyond(false);
      setSearchError(err?.message || "Job listings could not be loaded.");
      setNoMatch(true);
      setJobs([]);
      setLoading(false); 
      return;
    }
  };


  // Screen-only state: quick filters on the results, the location sheet,
  // and whether every category is shown.
  const [view, setView] = useState({ fullTime: false, salary: false });
  const [showLoc, setShowLoc] = useState(false);
  const [allCats, setAllCats] = useState(false);

  const sv = j => isSv(j);
  const nearReady = near.on && near.status === "ready";
  const nearPlace = n => ((n?.area || n?.place || "").split(",")[0] || "").trim();
  const nearMsg = { denied: "Location access is blocked. Allow it in your browser's site settings to find jobs near you.", error: "Couldn't get your location. Check that location is on and try again.", unsupported: "This browser can't share your location." }[near.status];

  // Home's search button: with nothing typed it searches around you
  // ("Type a role, or just tap search").
  const runSearch = () => {
    if (!q.trim() && !nearReady && !internMode) { toggleNear(); return; }
    search();
  };
  const toggleInternships = () => {
    const nf = { ...filters, experience: filters.experience === "intern" ? "" : "intern" };
    setFilters(nf);
    setTab("search");
    if (q.trim() || nearReady || nf.experience === "intern") search(q, nf);
  };
  const onResumeTile = () => (profile || resumeState.error ? setShowResume(v => !v) : pickResume());
  // Location from the "Change" sheet: found or dropped without searching yet.
  const useLocation = async () => { if (near.status !== "locating") await locate(); };
  const dropLocation = () => setNear(n => ({ ...n, on: false }));

  // Results: view-only filters and the sort, over the jobs the search returned.
  const sortOptions = [
    resultNear && ["nearest", "Nearest first"],
    profile && ["match", "Best match"],
    !resultNear && ["relevant", "Most relevant"],
    ["recent", "Newest"],
  ].filter(Boolean);
  const sortKey = sortOptions.some(([k]) => k === sortBy) ? sortBy : sortOptions[0][0];
  const sorted = sortKey === "match" ? sortByMatch(jobs, profile)
    : sortKey === "recent" ? [...jobs].sort((a, b) => (Date.parse(b.postedAt || "") || 0) - (Date.parse(a.postedAt || "") || 0))
    : jobs;
  const shown = sorted.filter(j => (!view.fullTime || /full/i.test(j.type || "")) && (!view.salary || j.salary));
  const filtersOn = Boolean(filters.location || filters.remote || filters.hybrid || filters.onsite || filters.experience || filters.posted !== "month");
  const EXP_LABEL = { "": "Experience", intern: "Internship", entry: "Entry level", mid: "Mid-level", senior: "Senior" };

  const screen = tab !== "search" ? tab : (loading && searched) ? "searching" : searched ? "results" : "home";

  const MatchBadge = ({ job }) => {
    const m = profile && matchJob(profile, job);
    if (!m) return null;
    return <span className={`jsp-match ${m.tone}`} title={m.matched.length ? `Your skills here: ${m.matched.join(", ")}` : "Few of your skills are mentioned"}>{m.score}% match</span>;
  };

  const Card = ({ job }) => {
    const color = companyColor(job);
    const intern = job.experienceLevel === "Internship" || job.type === "Internship";
    const pay = job.salary ? formatSalary(job.salary.min, job.salary.max, job.salary.currency) + payPeriodSuffix(job.salary.period) : null;
    const closed = closedReason(job);
    const due = !closed && deadlineLabel(job);
    const on = sv(job);
    return (
      <article className="jsp-card jsp-job" onClick={() => setDetail(job)}>
        <div className="jsp-jtop">
          <div className="jsp-letter" style={{ background: `${color}1F`, color }} aria-hidden="true">{((job.company || job.title || "").trim()[0] || "?").toUpperCase()}</div>
          <div className="jsp-jinfo">
            <h3 className="jsp-jt">{job.title}</h3>
            <p className="jsp-jc">{[job.company, job.location].filter(Boolean).join(" · ")}</p>
          </div>
          <button type="button" className={`jsp-save${on ? " on" : ""}`} onClick={e => togSv(job, e)} aria-pressed={on} aria-label={on ? `Remove ${job.title} from saved` : `Save ${job.title}`}>
            <Bookmark size={20} strokeWidth={2} fill={on ? "currentColor" : "none"} />
          </button>
        </div>
        <div className="jsp-tags">
          {job.type && <span className="jsp-tag">{job.type}</span>}
          {job.experienceLevel && job.experienceLevel !== job.type && <span className="jsp-tag lvl">{job.experienceLevel}</span>}
          {job.distance != null
            ? <span className="jsp-tag dist"><MapPin size={13} strokeWidth={2} />{fmtKm(job.distance)}</span>
            : job.remote ? <span className="jsp-tag remote">Remote</span>
            : job.postedAt ? <span className="jsp-tag dist"><Clock size={13} strokeWidth={2} />{timeAgo(job.postedAt)}</span> : null}
          <MatchBadge job={job} />
          {closed ? <span className="jsp-tag bad">Closed</span> : due && <span className="jsp-tag ok">{due}</span>}
        </div>
        <div className="jsp-jfoot">
          <span className={`jsp-pay${pay ? "" : " none"}`}>{pay || (intern ? "Stipend not shown" : "Salary not shown")}</span>
          <button type="button" className="jsp-view" onClick={e => { e.stopPropagation(); setDetail(job); }} aria-label={`View job: ${job.title}`}>View job</button>
        </div>
      </article>
    );
  };

  const SkelCard = () => (
    <div className="jsp-card jsp-skel" aria-hidden="true">
      <div className="jsp-skelr">
        <div className="jsp-sb2" style={{ width: 48, height: 48, borderRadius: 14, flexShrink: 0 }} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="jsp-sb2" style={{ height: 14, width: "62%" }} />
          <div className="jsp-sb2" style={{ height: 12, width: "40%" }} />
        </div>
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <div className="jsp-sb2" style={{ height: 24, width: 72, borderRadius: 999 }} />
        <div className="jsp-sb2" style={{ height: 24, width: 84, borderRadius: 999 }} />
      </div>
      <div className="jsp-sb2" style={{ height: 1, width: "100%" }} />
      <div className="jsp-skelr" style={{ justifyContent: "space-between" }}>
        <div className="jsp-sb2" style={{ height: 14, width: 110 }} />
        <div className="jsp-sb2" style={{ height: 44, width: 96, borderRadius: 999 }} />
      </div>
    </div>
  );

  const Empty = ({ title, sub, action }) => (
    <div className="jsp-empty">
      <div className="jsp-emico"><Search size={24} strokeWidth={2} /></div>
      <h2 className="jsp-emtit">{title}</h2>
      <p className="jsp-emsub">{sub}</p>
      {action}
    </div>
  );

  const BrandBar = () => (
    <header className="jsp-top">
      <div className="jsp-brand">
        <span className="jsp-mark" aria-hidden="true"><Briefcase size={18} strokeWidth={2} /></span>
        <h1>AI Job Search</h1>
      </div>
      <button type="button" className="jsp-round" onClick={onClose} aria-label="Close job search"><X size={20} strokeWidth={2} /></button>
    </header>
  );

  const Detail = ({ job }) => {
    // Scored against the user's resume (utils/resumeMatch.js); without one
    // the card asks for it instead of showing a made-up number.
    const m = profile ? matchJob(profile, job) : null;
    const score = m?.score ?? 0;
    const matched = m?.matched || [];
    const missing = m?.missing || [];
    const fit = fits[job.id];
    const r = 30, cx = 35, cy = 35, circ = 2 * Math.PI * r;
    // Where the job is, and the way there from you: the road route when your
    // location is known (a "near me" search), else the place to get directions to.
    const here = resultNear || (near.lat != null && near.lng != null ? near : null);
    const onMap = !job.remote && job.lat != null && job.lng != null;
    const km = job.distance ?? (here && onMap ? distanceKm(here.lat, here.lng, job.lat, job.lng) : null);
    const route = onMap && {
      title: here ? `Getting to ${job.company || "this job"}` : `${job.company || "This job"} on the map`,
      subject: job.company || job.title,
      route: true,
      center: here ? { lat: here.lat, lng: here.lng } : null,
      places: [{ name: job.company || job.title, location: { lat: job.lat, lng: job.lng }, category: job.location, distanceMeters: km != null ? Math.round(km * 1000) : null }],
      status: "ok",
    };

    return (
      <div className="jsp-det">
        <div className="jsp-dhd">
          <button className="jsp-backb" onClick={() => setDetail(null)}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="15 18 9 12 15 6" /></svg>
            Back to results
          </button>
          <div className="jsp-dacts">
            <button className={`jsp-dactb ${isSv(job) ? "on" : ""}`} onClick={() => togSv(job)}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill={isSv(job) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
              <span>{isSv(job) ? "Saved" : "Save"}</span>
            </button>
            <button className="jsp-applybig" onClick={e => { e.stopPropagation(); window.open(job.applyUrl, "_blank", "noopener,noreferrer"); }}>
              Apply Now <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
            </button>
            <button className="jsp-xb" onClick={onClose} aria-label="Close job search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg></button>
          </div>
        </div>
        <div className="jsp-dbody">
          <div className="jsp-dmain">
            <div className="jsp-dco">
              <CompanyLogo job={job} size={56} radius={14} className="jsp-dlogo" />
              <div><p className="jsp-djt">{job.title}</p><p className="jsp-djco">{job.company} · {job.location}</p></div>
            </div>
            <div className="jsp-dbdgs">
              {job.remote && <span className="b-r" style={{ fontSize: 12, padding: "4px 11px" }}>Remote</span>}
              <span className="b-t" style={{ fontSize: 12, padding: "4px 11px" }}>{job.type}</span>
              {job.experienceLevel !== job.type && <span className="b-e" style={{ fontSize: 12, padding: "4px 11px" }}>{job.experienceLevel}</span>}
              {closedReason(job)
                ? <span className="b-x" style={{ fontSize: 12, padding: "4px 11px" }}>This listing has closed</span>
                : <span className="b-d" style={{ fontSize: 12, padding: "4px 11px" }}>{deadlineLabel(job) || "Accepting applications"}</span>}
              {job.postedAt && <span className="b-t" style={{ fontSize: 12, padding: "4px 11px" }}>Posted {timeAgo(job.postedAt)}</span>}
              {job.salary && <span style={{ padding: "4px 11px", borderRadius: 100, fontSize: 12, fontWeight: 700, background: "var(--oks)", color: "var(--ok)" }}>{job.experienceLevel === "Internship" ? "Stipend " : ""}{formatSalary(job.salary.min, job.salary.max, job.salary.currency)}{payPeriodSuffix(job.salary.period)}</span>}
            </div>
            {route && <div className="jsp-route"><NearbyMapCard data={route} /></div>}
            {job.description && (
              <>
                <p className="jsp-stit">About the Role</p>
                <p className="jsp-desc">{job.description}</p>
              </>
            )}
            
            {job.responsibilities && job.responsibilities.length > 0 && (
              <>
                <hr className="jsp-hr" />
                <p className="jsp-stit">Responsibilities</p>
                <ul className="jsp-rlist">
                  {job.responsibilities.map(r => <li key={r} className="jsp-rit"><span className="jsp-rdot" />{r}</li>)}
                </ul>
              </>
            )}

            {(job.skills && job.skills.length > 0) && (
              <>
                <hr className="jsp-hr" />
                <p className="jsp-stit">Skills</p>
                <div className="jsp-skg">{job.skills.map(s => <span key={s} className="jsp-sk">{s}</span>)}</div>
              </>
            )}
          </div>
          <div className="jsp-dside">
            <div className="jsp-aic">
              <div className="jsp-aihd"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--ac)" strokeWidth="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg><span className="jsp-ailbl">Resume Match</span></div>
              {!m ? (
                <div className="jsp-rempty">
                  <p>See how well you fit this {job.experienceLevel === "Internship" ? "internship" : "job"}: your matching skills, what's missing and what to do before applying.</p>
                  <button type="button" className="jsp-cta" onClick={pickResume} disabled={resumeState.busy}>{resumeState.busy ? "Reading resume…" : "Add your resume"}</button>
                </div>
              ) : (<>
                <div className="jsp-rw">
                  <svg width="70" height="70" viewBox="0 0 70 70">
                    <circle cx={cx} cy={cy} r={r} fill="none" className="jsp-rtrack" strokeWidth="7" />
                    <circle cx={cx} cy={cy} r={r} fill="none" stroke="url(#jg)" strokeWidth="7" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ - (score / 100) * circ} transform={`rotate(-90 ${cx} ${cy})`} />
                    <defs><linearGradient id="jg" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" style={{ stopColor: "var(--ac)", stopOpacity: .65 }} /><stop offset="100%" style={{ stopColor: "var(--ac)" }} /></linearGradient></defs>
                  </svg>
                  <div className="jsp-rn"><span className="jsp-rbig">{score}</span><span className="jsp-rpct">%</span></div>
                </div>
                <div style={{ textAlign: "center", marginBottom: 10 }}><span className={`jsp-match ${m.tone}`}>{m.label}</span></div>
                {fit && typeof fit === "object" && fit.verdict && <p className="jsp-verdict">{fit.verdict}</p>}
                {matched.length > 0 && <div><div className="jsp-ml">Your matching skills</div><div className="jsp-mt">{matched.map(s => <span key={s} className="m-y">✓ {s}</span>)}</div></div>}
                {missing.length > 0 && <div><div className="jsp-ml">Not on your resume</div><div className="jsp-mt">{missing.map(s => <span key={s} className="m-n">✗ {s}</span>)}</div></div>}
                {fit === "loading" && <div className="jsp-fitload"><div className="jsp-spin" />Working out how to stand out…</div>}
                {fit && typeof fit === "object" && (fit.tips.length > 0 || fit.gaps.length > 0) && (
                  <div><div className="jsp-ml" style={{ marginBottom: 6 }}>Before you apply</div><div className="jsp-sugl">{(fit.tips.length ? fit.tips : fit.gaps).map((t, i) => <div key={i} className="jsp-sugi"><span style={{ color: "var(--ac)" }}>→</span>{t}</div>)}</div></div>
                )}
                {fit === "failed" && missing.length > 0 && <div><div className="jsp-ml" style={{ marginBottom: 6 }}>Before you apply</div><div className="jsp-sugl">{missing.slice(0, 3).map((t, i) => <div key={i} className="jsp-sugi"><span style={{ color: "var(--ac)" }}>→</span>{`Show any ${t} experience, or learn the basics`}</div>)}</div></div>}
              </>)}
            </div>
            <div className="jsp-coc">
              <p className="jsp-stit" style={{ fontSize: 12, marginBottom: 8 }}>Company Info</p>
              {[job.industry && ["Industry", job.industry], job.website && ["Website", job.website], ["Location", job.location]].filter(Boolean).map(([k, v]) => <div key={k} className="jsp-cor"><span className="jsp-cok">{k}</span><span className="jsp-cov" style={k === "Website" ? { color: "var(--ac)", cursor: "pointer", textDecoration: "underline" } : {}} onClick={(e) => { if (k === "Website") { e.stopPropagation(); window.open(v); } }}>{k === "Website" ? "Link" : v}</span></div>)}
              {job.contact && (
                <>
                  <div className="jsp-cor"><span className="jsp-cok">HR Email</span><span className="jsp-cov" style={{ color: "var(--ac)", cursor: "pointer", textDecoration: "underline" }} onClick={(e) => { e.stopPropagation(); window.open(`mailto:${job.contact.email}`); }}>{job.contact.email}</span></div>
                  <div className="jsp-cor"><span className="jsp-cok">HR Phone</span><span className="jsp-cov">{job.contact.phone}</span></div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const POPULAR = ["Software Engineer", "Delivery Partner", "Driver", "Sales Executive", "Receptionist", "Data Analyst"];
  const INTERN_POPULAR = ["Software", "Marketing", "Design", "Finance", "Data Analyst", "Content Writing"];
  const navItems = [["search", "Search", Search], ["saved", "Saved", Bookmark], ["history", "History", Clock]];
  const backHome = () => { setSearched(false); setShowFilters(false); };
  const searchingLabel = [q.trim() || (internMode ? "Internships" : "All jobs"), resultNear && nearPlace(resultNear), resultNear && `${resultNear.radius} km`].filter(Boolean).join(" · ");

  return (
    <>
      <style>{S}</style>
      <div className="jsp-ov">
        <div className="jsp-box" role="dialog" aria-modal="true" aria-label="AI Job Search">

          {/* ── HOME ── */}
          {screen === "home" && <>
            <BrandBar />
            <main className="jsp-page">
              <div className="jsp-col">
                <div className="jsp-hero">
                  <h2>{internMode ? "Find an internship that fits your day" : "Find work that fits your day"}</h2>
                  <p>{internMode ? "Open internships near you, remote or hybrid. Type a field, or just tap search." : "Search 300+ job types near you. Type a role, or just tap search."}</p>
                </div>

                <form className="jsp-card jsp-findc" onSubmit={e => { e.preventDefault(); runSearch(); }}>
                  <label className="jsp-lbl" htmlFor="jsp-what">What {noun.one}?</label>
                  <div className="jsp-field">
                    <Search size={18} strokeWidth={2} />
                    <input id="jsp-what" className="jsp-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Role, skill or company" autoComplete="off" enterKeyHint="search" />
                  </div>
                  <div className="jsp-locrow">
                    <MapPin size={18} strokeWidth={2} />
                    <span>{near.status === "locating" ? "Finding your location…" : nearReady ? `${nearPlace(near) || "Your location"} · within ${near.radius} km` : `Anywhere${homeCountry() ? ` in ${countryName(homeCountry())}` : ""} · add a city to your search`}</span>
                    <button type="button" className="jsp-link" onClick={() => setShowLoc(true)} aria-label="Change location">Change</button>
                  </div>
                  <button type="submit" className="jsp-primary" disabled={near.status === "locating"}>
                    Search {noun.many} <ArrowRight size={18} strokeWidth={2} />
                  </button>
                  {nearMsg && <p className="jsp-note" role="alert">{nearMsg}</p>}
                </form>

                <div className="jsp-tiles">
                  <button type="button" className={`jsp-tile${near.on ? " on" : ""}`} onClick={toggleNear} disabled={near.status === "locating"} aria-pressed={near.on}>
                    <span className="jsp-tico">{near.status === "locating" ? <span className="jsp-spin" /> : <Navigation size={20} strokeWidth={2} />}</span>
                    {noun.Many} near me
                  </button>
                  <button type="button" className={`jsp-tile${internMode ? " on" : ""}`} onClick={toggleInternships} aria-pressed={internMode}>
                    <span className="jsp-tico"><GraduationCap size={20} strokeWidth={2} /></span>
                    Internships
                  </button>
                  <button type="button" className={`jsp-tile${profile ? " on" : ""}`} onClick={onResumeTile} disabled={resumeState.busy} aria-haspopup="dialog">
                    <span className="jsp-tico">{resumeState.busy ? <span className="jsp-spin" /> : profile ? <FileCheck2 size={20} strokeWidth={2} /> : <FileText size={20} strokeWidth={2} />}</span>
                    {resumeState.busy ? "Reading resume…" : profile ? "Resume match on" : "Match my resume"}
                  </button>
                </div>

                <section className="jsp-sec" aria-labelledby="jsp-pop">
                  <div className="jsp-sechd"><h3 id="jsp-pop">Popular {nearReady && nearPlace(near) ? `in ${nearPlace(near)}` : "searches"}</h3></div>
                  <div className="jsp-chips">
                    {(internMode ? INTERN_POPULAR : POPULAR).map(s => <button key={s} type="button" className="jsp-chip" onClick={() => { setQ(s); search(s); }}>{s}</button>)}
                  </div>
                </section>

                <section className="jsp-sec" aria-labelledby="jsp-cat">
                  <div className="jsp-sechd">
                    <h3 id="jsp-cat">Browse by category</h3>
                    <button type="button" className="jsp-link" onClick={() => setAllCats(v => !v)} aria-expanded={allCats}>{allCats ? "Show less" : "See all"}</button>
                  </div>
                  <div className="jsp-cats">
                    {(allCats ? JOB_CATEGORIES : JOB_CATEGORIES.slice(0, 8)).map(([icon, label, query], i) => {
                      const CatIcon = icon;
                      return (
                        <button key={label} type="button" className="jsp-cat" style={{ animationDelay: `${Math.min(i, 8) * 0.02}s` }} onClick={() => { setQ(query); search(query); }}>
                          <span className="jsp-catico" aria-hidden="true"><CatIcon size={20} strokeWidth={2} /></span>{label}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            </main>
          </>}

          {/* ── SEARCHING ── */}
          {screen === "searching" && <>
            <header className="jsp-top">
              <button type="button" className="jsp-round" onClick={backHome} aria-label="Back to search"><ArrowLeft size={20} strokeWidth={2} /></button>
              <div className="jsp-qpill"><Search size={16} strokeWidth={2} /><span>{searchingLabel}</span></div>
            </header>
            <main className="jsp-page">
              <div className="jsp-col">
                <section className="jsp-card jsp-scan" role="status" aria-live="polite">
                  <div className="jsp-radar" aria-hidden="true"><i /><i /><i /><b><Briefcase size={22} strokeWidth={2} /></b></div>
                  <h2>{resultNear ? `Finding ${noun.many} near you` : `Finding ${noun.many} for you`}</h2>
                  <p>{resultNear ? `Looking within ${resultNear.radius} km of ${nearPlace(resultNear) || "you"}` : q.trim() ? `Checking open listings for “${q.trim()}”` : "Checking open listings"}</p>
                  <ul className="jsp-steps">
                    {(resultNear
                      ? [["done", "Found your location"], ["active", `Scanning ${noun.many} nearby`], ["pending", "Sorting by distance"]]
                      : [["done", "Read your search"], ["active", `Scanning open ${noun.many}`], ["pending", profile ? "Matching to your resume" : "Hiding closed listings"]]
                    ).map(([state, text]) => (
                      <li key={text} className={state}>
                        <span className="jsp-stepi" aria-hidden="true">{state === "done" && <Check size={14} strokeWidth={2.5} />}</span>
                        {text}<span className="jsp-sr">{state === "done" ? " (done)" : state === "active" ? " (in progress)" : " (next)"}</span>
                      </li>
                    ))}
                  </ul>
                </section>
                <div className="jsp-skels"><SkelCard /><SkelCard /></div>
              </div>
            </main>
          </>}

          {/* ── RESULTS ── */}
          {screen === "results" && <>
            <header className="jsp-top">
              <button type="button" className="jsp-round" onClick={backHome} aria-label="Back to job search home"><ArrowLeft size={20} strokeWidth={2} /></button>
              <form className="jsp-sform" role="search" onSubmit={e => { e.preventDefault(); search(); }}>
                <label className="jsp-sr" htmlFor="jsp-rq">Search {noun.many}</label>
                <div className="jsp-field">
                  <Search size={17} strokeWidth={2} />
                  <input id="jsp-rq" className="jsp-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Role, skill or company" autoComplete="off" enterKeyHint="search" />
                </div>
              </form>
              <button type="button" className="jsp-round dark" style={{ position: "relative" }} onClick={() => setShowFilters(true)} aria-label={filtersOn ? "Filters (some on)" : "Filters"} aria-haspopup="dialog">
                <SlidersHorizontal size={19} strokeWidth={2} />
                {filtersOn && <span aria-hidden="true" style={{ position: "absolute", top: 9, right: 9, width: 8, height: 8, borderRadius: "50%", background: "var(--acx)", boxShadow: "0 0 0 2px var(--tx)" }} />}
              </button>
            </header>
            <main className="jsp-page">
              <div className="jsp-col wide">
                <div className="jsp-fchips" role="group" aria-label="Quick filters">
                  <button type="button" className={`jsp-fchip${near.on ? " on" : ""}`} onClick={toggleNear} disabled={near.status === "locating"} aria-pressed={near.on}>
                    <MapPin size={15} strokeWidth={2} />{near.on ? `Within ${near.radius} km` : "Near me"}
                  </button>
                  <button type="button" className={`jsp-fchip${view.fullTime ? " on" : ""}`} onClick={() => setView(v => ({ ...v, fullTime: !v.fullTime }))} aria-pressed={view.fullTime}>Full-time</button>
                  <button type="button" className={`jsp-fchip${filters.experience ? " on" : ""}`} onClick={() => setShowFilters(true)} aria-haspopup="dialog">
                    {EXP_LABEL[filters.experience] || "Experience"}<ChevronDown size={15} strokeWidth={2} />
                  </button>
                  <button type="button" className={`jsp-fchip${view.salary ? " on" : ""}`} onClick={() => setView(v => ({ ...v, salary: !v.salary }))} aria-pressed={view.salary} title="Only jobs that show a salary">Salary</button>
                  <button type="button" className={`jsp-fchip${filters.remote ? " on" : ""}`} aria-pressed={filters.remote}
                    onClick={() => { const nf = { ...filters, remote: !filters.remote }; setFilters(nf); search(q, nf); }}>Remote</button>
                </div>
                {nearMsg && <p className="jsp-note" role="alert" style={{ margin: "0 0 12px" }}>{nearMsg}</p>}

                {noMatch ? (resultNear
                  ? <Empty title={`No ${noun.many} within ${resultNear.radius} km`} sub={`Nothing matched around ${resultNear.area || resultNear.place || "you"} right now.`}
                      action={resultNear.radius < RADIUS_OPTIONS[RADIUS_OPTIONS.length - 1] && <button type="button" className="jsp-cta" onClick={() => setRadius(RADIUS_OPTIONS.find(r => r > resultNear.radius))}>Search within {RADIUS_OPTIONS.find(r => r > resultNear.radius)} km</button>} />
                  : searchError ? <Empty title="Job search isn't working right now" sub={searchError} action={<button type="button" className="jsp-cta" onClick={() => search(q)}>Try again</button>} />
                  : <Empty title={internMode ? "No open internships found" : "No jobs found"}
                      sub={hiddenClosed > 0
                        ? `${hiddenClosed} matching listing${hiddenClosed === 1 ? " has" : "s have"} expired or closed. Try a wider "Posted" range or different keywords.`
                        : "We couldn't find any open listings matching your search right now."} />
                ) : <>
                  <div className="jsp-reshd2">
                    <div>
                      <h2>{shown.length} {shown.length === 1 ? noun.one : noun.many} {resultNear && !beyond ? "near you" : "found"}</h2>
                      {resultNear && beyond && <p>None within {resultNear.radius} km, so the nearest are shown</p>}
                      {hiddenClosed > 0 && <p>{hiddenClosed} expired or closed listing{hiddenClosed === 1 ? "" : "s"} hidden</p>}
                    </div>
                    <div className="jsp-sortw">
                      <label className="jsp-sr" htmlFor="jsp-sort">Sort {noun.many}</label>
                      <select id="jsp-sort" value={sortKey} onChange={e => setSortBy(e.target.value)}>
                        {sortOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                      </select>
                      <ChevronDown size={16} strokeWidth={2} />
                    </div>
                  </div>
                  {shown.length > 0
                    ? <div className="jsp-list">{shown.map(j => <Card key={j.id} job={j} />)}</div>
                    : <Empty title="Nothing with these filters" sub={`None of the ${jobs.length} ${noun.many} found match the quick filters.`}
                        action={<button type="button" className="jsp-cta alt" onClick={() => setView({ fullTime: false, salary: false })}>Clear quick filters</button>} />}
                </>}
              </div>
            </main>
          </>}

          {/* ── SAVED / HISTORY ── */}
          {(screen === "saved" || screen === "history") && <>
            <BrandBar />
            <main className="jsp-page">
              <div className={`jsp-col${screen === "saved" ? " wide" : ""}`}>
                <h2 className="jsp-pghd">{screen === "saved" ? "Saved" : "Recent searches"}</h2>
                {screen === "saved" && (saved.length === 0
                  ? <Empty title="No saved jobs yet" sub="Tap the bookmark on any job or internship to keep it here." />
                  : <div className="jsp-list">{saved.map(j => <Card key={j.id} job={j} />)}</div>)}
                {screen === "history" && (hist.length === 0
                  ? <Empty title="No searches yet" sub="Your recent searches will show up here." />
                  : hist.map((h, i) => (
                    <button key={i} type="button" className="jsp-hrow" onClick={() => { setQ(h); setTab("search"); search(h); }}>
                      <Clock size={17} strokeWidth={2} /><span>{h}</span><ChevronRight size={17} strokeWidth={2} />
                    </button>
                  )))}
              </div>
            </main>
          </>}

          {/* ── Bottom navigation ── */}
          {screen !== "searching" && (
            <nav className="jsp-nav" aria-label="Job search">
              {navItems.map(([id, label, icon]) => { const NavIcon = icon; return (
                <button key={id} type="button" className={`jsp-navb${tab === id ? " on" : ""}`} onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined}>
                  <NavIcon size={22} strokeWidth={2} />
                  {label}
                  {id === "saved" && saved.length > 0 && <span className="jsp-count" aria-label={`${saved.length} saved`}>{saved.length}</span>}
                </button>
              ); })}
            </nav>
          )}

          {/* ── Location sheet (Home's "Change") ── */}
          {showLoc && <>
            <div className="jsp-scrim" onClick={() => setShowLoc(false)} />
            <div className="jsp-sheet" role="dialog" aria-modal="true" aria-labelledby="jsp-loc-h">
              <div className="jsp-grip" />
              <div className="jsp-shhd"><h2 id="jsp-loc-h">Location</h2><button type="button" className="jsp-xb" onClick={() => setShowLoc(false)} aria-label="Close"><X size={18} strokeWidth={2} /></button></div>
              <div>
                <p className="jsp-sbt">Where</p>
                <p className="jsp-sbhint" style={{ margin: "0 0 12px", fontSize: 14, color: "var(--tx2)" }}>
                  {nearReady ? `Using your location: ${near.area || near.place || "found"}.` : "Search around where you are, or add a city to what you type (for example “Driver Chennai”)."}
                </p>
                {nearReady
                  ? <button type="button" className="jsp-cta alt" onClick={dropLocation}>Stop using my location</button>
                  : <button type="button" className="jsp-cta" onClick={useLocation} disabled={near.status === "locating"}>{near.status === "locating" ? <><span className="jsp-spin" /> Finding you…</> : <><Navigation size={17} strokeWidth={2} /> Use my location</>}</button>}
                {nearMsg && <p className="jsp-note" role="alert">{nearMsg}</p>}
              </div>
              <div>
                <p className="jsp-sbt" id="jsp-rad-l">Distance</p>
                <div className="jsp-rads" role="group" aria-labelledby="jsp-rad-l">
                  {RADIUS_OPTIONS.map(km => <button key={km} type="button" className={`jsp-rad${near.radius === km ? " on" : ""}`} aria-pressed={near.radius === km} onClick={() => setNear(n => ({ ...n, radius: km }))}>{km} km</button>)}
                </div>
              </div>
              <button type="button" className="jsp-primary" onClick={() => setShowLoc(false)}>Done</button>
            </div>
          </>}

          {/* ── Filters sheet (Results) ── */}
          {showFilters && screen === "results" && <>
            <div className="jsp-scrim" onClick={() => setShowFilters(false)} />
            <div className="jsp-sheet" role="dialog" aria-modal="true" aria-labelledby="jsp-f-h">
              <div className="jsp-grip" />
              <div className="jsp-shhd"><h2 id="jsp-f-h">Filters</h2><button type="button" className="jsp-xb" onClick={() => setShowFilters(false)} aria-label="Close filters"><X size={18} strokeWidth={2} /></button></div>
              {nearReady && (
                <div>
                  <p className="jsp-sbt" id="jsp-f-rad">Distance</p>
                  <div className="jsp-rads" role="group" aria-labelledby="jsp-f-rad">
                    {RADIUS_OPTIONS.map(km => <button key={km} type="button" className={`jsp-rad${near.radius === km ? " on" : ""}`} aria-pressed={near.radius === km} onClick={() => setRadius(km)}>{km} km</button>)}
                  </div>
                </div>
              )}
              <div><label className="jsp-sbt" htmlFor="jsp-f-loc" style={{ display: "block" }}>City</label><input id="jsp-f-loc" className="jsp-sbinp" value={filters.location} onChange={e => setFilters(f => ({ ...f, location: e.target.value }))} onKeyDown={e => { if (e.key === "Enter") search(); }} placeholder="Filter by city…" /></div>
              <div><p className="jsp-sbt">Work type</p>
                {[["Remote", "remote"], ["Hybrid", "hybrid"], ["On-site", "onsite"]].map(([t, key]) => (
                  <div key={t} className="jsp-togrow">
                    <span className="jsp-toglbl" id={`jsp-t-${key}`}>{t}</span>
                    <button type="button" className={`jsp-tog ${filters[key] ? "on" : "off"}`} role="switch" aria-checked={!!filters[key]} aria-labelledby={`jsp-t-${key}`} onClick={() => { const nf = { ...filters, [key]: !filters[key] }; setFilters(nf); search(q, nf); }}><span className="jsp-togk" /></button>
                  </div>
                ))}
              </div>
              <div><label className="jsp-sbt" htmlFor="jsp-f-posted" style={{ display: "block" }}>Posted</label>
                <select id="jsp-f-posted" className="jsp-sbsel" value={filters.posted} onChange={e => { const nf = { ...filters, posted: e.target.value }; setFilters(nf); search(q, nf); }}>
                  {POSTED_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
                <p className="jsp-sbhint">Expired listings, and undated ones older than {MAX_OPEN_DAYS} days, are always hidden.</p>
              </div>
              <div><label className="jsp-sbt" htmlFor="jsp-f-exp" style={{ display: "block" }}>Experience</label>
                <select id="jsp-f-exp" className="jsp-sbsel" value={filters.experience} onChange={e => { const nf = { ...filters, experience: e.target.value }; setFilters(nf); search(q, nf); }}>
                  <option value="">Any</option><option value="intern">Internship</option><option value="entry">Entry Level</option><option value="mid">Mid-Level</option><option value="senior">Senior</option>
                </select>
              </div>
              <button type="button" className="jsp-primary" onClick={() => { setShowFilters(false); search(); }}>Apply filters</button>
            </div>
          </>}

          {/* ── Resume sheet ── */}
          <input ref={resumeInput} type="file" hidden accept=".pdf,.docx,.txt,.md,.rtf,application/pdf" onChange={e => { onResumeFile(e.target.files?.[0]); e.target.value = ""; }} />
          {showResume && <>
            <div className="jsp-scrim" style={{ zIndex: 50 }} onClick={() => setShowResume(false)} />
            <div className="jsp-sheet" style={{ zIndex: 51 }} role="dialog" aria-modal="true" aria-labelledby="jsp-res-h">
              <div className="jsp-grip" />
              <div className="jsp-shhd"><h2 id="jsp-res-h">Your resume</h2><button type="button" className="jsp-xb" onClick={() => setShowResume(false)} aria-label="Close"><X size={18} strokeWidth={2} /></button></div>
              {resumeState.error && <p className="jsp-reserr" role="alert">{resumeState.error}</p>}
              {profile ? (<>
                <div>
                  <p className="jsp-reshd">{profile.headline || profile.titles?.[0] || "Your resume"}</p>
                  <p className="jsp-resmeta">{[profile.years != null && `${profile.years} yr${profile.years === 1 ? "" : "s"} experience`, profile.education, profile.fileName].filter(Boolean).join(" · ")}</p>
                </div>
                {profile.summary && <p className="jsp-ressum">{profile.summary}</p>}
                <div>
                  <div className="jsp-ml">Skills we match on ({profile.skills.length})</div>
                  <div className="jsp-mt">{profile.skills.map(s => <span key={s} className="jsp-sk">{s}</span>)}</div>
                </div>
                <div className="jsp-resacts">
                  {resumeQuery(profile) && <button type="button" className="jsp-cta" onClick={() => { const rq = resumeQuery(profile); setShowResume(false); setQ(rq); setTab("search"); search(rq); }}>Find jobs for me</button>}
                  <button type="button" className="jsp-cta alt" onClick={pickResume}>Replace</button>
                  <button type="button" className="jsp-resrm" onClick={removeResume}>Remove</button>
                </div>
                <p className="jsp-resnote">Your resume is read once to find your skills. Only that summary is kept, on this device.</p>
              </>) : (
                <div className="jsp-resacts"><button type="button" className="jsp-cta" onClick={pickResume}>Try another file</button></div>
              )}
            </div>
          </>}

          {/* Details cover the whole panel, so there is room to read them. */}
          {detail && <Detail job={detail} />}
        </div>
      </div>
    </>
  );
}
