// Planar side-pose screening. Units: mm, s, radians; body mass normalized to one.
#include <algorithm>
#include <array>
#include <cmath>
#include <fstream>
#include <iostream>
#include <iomanip>
#include <sstream>
#include <string>
#include <vector>
using namespace std;
constexpr double PI=3.14159265358979323846;
struct Vec {double x=0,y=0; Vec operator+(Vec b)const{return {x+b.x,y+b.y};} Vec operator-(Vec b)const{return {x-b.x,y-b.y};} Vec operator*(double a)const{return {x*a,y*a};}};
double dot(Vec a,Vec b){return a.x*b.x+a.y*b.y;}
double cross(Vec a,Vec b){return a.x*b.y-a.y*b.x;}
double norm(Vec a){return sqrt(dot(a,a));}
Vec perp(Vec a){return {-a.y,a.x};}
struct Rail {Vec a,b,t,n; double len, xmin,xmax,ymin,ymax;};
struct Contact {Vec r,n,t;double depth,jn=0,jt=0;};
struct Design {string id;double mouth,gap,length,stagger,bulge,knee;};
struct Trial {int id,pose;double off,yaw,wall,floor,speed,com,patch,over;};
vector<vector<Vec>> shapes;
vector<Rail> build(Design d){
 const double rad=4; vector<Rail> rails;
 for(int side:{-1,1}){
  double nose=(side==1)?-d.stagger:0; double knee=(side==1)?d.length-d.knee:d.length;
  vector<Vec> points; int steps = (abs(d.bulge)<.0001)?1:4;
  for(int i=0;i<=steps;i++){
   double u=double(i)/steps;
   double w=d.gap/2+(d.mouth-d.gap)/2*(1-u)+d.bulge*4*u*(1-u);
   points.push_back({nose+(knee-nose)*u,side*w});
  }
  points.push_back({d.length+180,side*d.gap/2});
  // Offset the capsule centre lines out from the specified clear inner faces.
  vector<Vec> normals;
  for(size_t i=0;i+1<points.size();i++){
   Vec dir=points[i+1]-points[i];normals.push_back(perp(dir)*(side*rad/norm(dir)));
  }
  for(size_t i=0;i<points.size();i++){
   if(i==0)points[i]=points[i]+normals[0];
   else if(i+1==points.size())points[i]=points[i]+normals.back();
   else { Vec n=normals[i-1]+normals[i];points[i]=points[i]+n*(rad*rad/dot(n,normals[i]));}
  }
  for(size_t i=0;i+1<points.size();i++){
   Vec a=points[i],b=points[i+1];double len=norm(b-a); Vec t=(b-a)*(1/len);
   rails.push_back({a,b,t,perp(t)*double(-side),len,min(a.x,b.x)-rad,max(a.x,b.x)+rad,min(a.y,b.y)-rad,max(a.y,b.y)+rad});
  }
 }
 return rails;
}
int main(int argc,char**argv){
 if(argc<4){cerr<<"solver outlines.txt designs.txt trials.txt [timestep]";return 1;}
 ifstream gf(argv[1]); int ns;gf>>ns;for(int i=0;i<ns;i++){int n;gf>>n;vector<Vec>p(n);for(auto& v:p)gf>>v.x>>v.y;shapes.push_back(p);}
 ifstream df(argv[2]),tf(argv[3]);vector<Trial> trials; Trial v; while(tf>>v.id>>v.pose>>v.off>>v.yaw>>v.wall>>v.floor>>v.speed>>v.com>>v.patch>>v.over)trials.push_back(v);
 double dt=argc>4?stod(argv[4]):1./240;
 Design des{}; string row; bool retry=argc>5 && string(argv[5])=="retry";
 cout<<"design,trial,pose,offset,start_yaw,wall_mu,floor_mu,speed,com_x,patch,scale_y,outcome,yaw_deg,end,center_y,first_yaw,travel,max_penetration,retried\n";cout<<fixed<<setprecision(4);
 while(getline(df,row)){istringstream di(row); des.knee=0; if(!(di>>des.id>>des.mouth>>des.gap>>des.length>>des.stagger>>des.bulge))continue;di>>des.knee;
 auto rails=build(des);
 #pragma omp parallel for schedule(dynamic,16)
 for(size_t qi=0;qi<trials.size();qi++){
  auto q=trials[qi]; auto poly=shapes[q.pose];for(auto&v:poly){v.x-=q.com;v.y*=q.over;}
  double ang=q.yaw*PI/180; Vec pos={-max(0.,des.stagger)-90,q.off},vel={q.speed,0};
  double omega=0,I=1350, maxdepth=0,xmin=0,xmax=0,ymin=0,ymax=0,travel=0,first=-1;
  int step=0; string status="timeout";
  vector<Vec> p(poly.size());vector<Contact> cons;cons.reserve(160);
  double cap=90+max(0.,des.stagger)+des.length+105+300;
  bool retried=false; double retreat=0, sidestep=0,sideSign=1; double stationary=0;Vec old=pos;double oldangle=ang;
  for(;travel<cap;step++,travel+=q.speed*dt){
   double ca=cos(ang),sa=sin(ang); xmin=ymin=1e10;xmax=ymax=-1e10;
   for(size_t j=0;j<poly.size();j++){
    Vec loc=poly[j];p[j]=pos+Vec{ca*loc.x-sa*loc.y,sa*loc.x+ca*loc.y};auto b=p[j];xmin=min(xmin,b.x);xmax=max(xmax,b.x);ymin=min(ymin,b.y);ymax=max(ymax,b.y);
   }
   double deg=acos(min(1.,abs(ca)))*180/PI;
   if(first<0 && xmax>=des.length)first=deg;
   if(xmax>=des.length+105 && xmin>=des.length-1 && (ymax>des.gap/2+1 || ymin < -des.gap/2-1)){status="bypass";break;}
   if(xmax>=des.length+105 && xmin>=des.length-1){status="delivered";break;}
   if(xmin>des.length+115 || abs(pos.y)>des.mouth/2+120){status="bypass";break;}
   if(step%24==0){
    if(norm(pos-old)<0.14 && abs(ang-oldangle)<0.0015)stationary+=24*dt;
    else stationary=0;
    old=pos;oldangle=ang;if(stationary>0.35 && retreat<=0 && sidestep<=0){
      if(retry && !retried){retried=true;retreat=40;sidestep=30;sideSign=(pos.y>0?-1.:1.);cap+=220;stationary=0;}
      else {status="stalled";break;}
    }
   }
   // Ground travels toward the lift in this frame. Elliptical sliding friction model.
   Vec ground={q.speed,0};
   if(retreat>0){ground={-q.speed,0};retreat-=q.speed*dt;}
   else if(sidestep>0){ground={0,sideSign*q.speed};sidestep-=q.speed*dt;}
   Vec slip=vel-ground;double denom=sqrt(dot(slip,slip)+pow(q.patch*omega,2));
   if(denom>1.e-10){
    double factor=min(1.,q.floor*9810*dt/denom);
    vel=vel-slip*factor; omega*=1-min(1.,factor*q.patch*q.patch/I);
   }
   cons.clear();
   for(auto&r:rails){
    if(xmax<r.xmin || xmin>r.xmax || ymax<r.ymin || ymin>r.ymax)continue;
    // Vertices at the continuous inner face. Outer face handles pieces deflected past a tip.
    double cs=dot(pos-r.a,r.n);Vec face=cs>=0?r.n:r.n*(-1.);
    for(auto b:p){
     double along=dot(b-r.a,r.t);if(along<0 || along>r.len)continue;
     double separation=dot(b-r.a,face);if(separation<-.75 || separation>=4)continue;
     double depth=4-separation;
     cons.push_back({b-pos,face,perp(face),depth});
    }
    // Capsule end against closest point of the convex body's edges. For an endpoint
    // inside the body, nearest boundary translates in the opposite direction.
    for(auto tip:{r.a,r.b}){
     if(tip.x<xmin-4 || tip.x>xmax+4 || tip.y<ymin-4 || tip.y>ymax+4)continue;
     double least=1e10;Vec near;bool inside=true;
     for(size_t j=0;j<p.size();j++){
      auto a=p[j],v=p[(j+1)%p.size()]-a;double f=clamp(dot(tip-a,v)/dot(v,v),0.,1.);
      auto cand=a+v*f;double ds=dot(cand-tip,cand-tip);if(ds<least){least=ds;near=cand;}
      if(cross(v,tip-a)<0)inside=false;
     }
     double gap=sqrt(least);if((gap>=4&&!inside) || gap<1e-8)continue;
     Vec n=(near-tip)*((inside?-1.:1.)/gap);cons.push_back({near-pos,n,perp(n),inside?4+gap:4-gap});
    }
   }
   for(auto&c:cons)maxdepth=max(maxdepth,c.depth);
   for(int k=0;k<8 && !cons.empty();k++){
    for(auto&c:cons){
     Vec at=vel+perp(c.r)*omega;double arm=cross(c.r,c.n);
     double gain=(min(60.,0.20*max(0.,c.depth-.025)/dt)-dot(at,c.n))/(1+arm*arm/I);
     double next=max(0.,c.jn+gain);gain=next-c.jn;c.jn=next;
     vel=vel+c.n*gain;omega+=gain*arm/I;
     arm=cross(c.r,c.t);at=vel+perp(c.r)*omega;gain=-dot(at,c.t)/(1+arm*arm/I);
     next=clamp(c.jt+gain,-q.wall*c.jn,q.wall*c.jn);gain=next-c.jt;c.jt=next;
     vel=vel+c.t*gain;omega+=gain*arm/I;
    }
   }
   pos=pos+vel*dt;ang+=omega*dt;
  }
  ostringstream o;o<<fixed<<setprecision(4)<<des.id<<","<<q.id<<","<<q.pose<<","<<q.off<<","<<q.yaw<<","<<q.wall<<","<<q.floor<<","<<q.speed<<","<<q.com<<","<<q.patch<<","<<q.over<<","<<status<<","<<acos(min(1.,abs(cos(ang))))*180/PI<<","<<(cos(ang)>0?"head":"base")<<","<<pos.y<<","<<first<<","<<travel<<","<<maxdepth<<","<<int(retried)<<"\n";
  #pragma omp critical
  cout<<o.str();
 }
 }
}
