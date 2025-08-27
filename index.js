const express = require("express");
const admin = require("firebase-admin");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const cors = require("cors");
const dotenv = require("dotenv");

dotenv.config();

const stripe = require("stripe")(process.env.PAYMENT_GATEWAY_KEY);

const app = express();
const port = process.env.PORT || 3900;

// middleware
app.use(cors());
app.use(express.json());


const decodedKey =Buffer.from(process.env.FB_SERVICE_KEY,'base64').toString('utf-8');

const serviceAccount = JSON.parse(decodedKey);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@rupudb.gt3dpny.mongodb.net/?retryWrites=true&w=majority&appName=RupuDB`;


const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    
    // await client.connect();

    const db = client.db("devForum");
    const postsCollection = db.collection("posts");
    const usersCollection = db.collection("users");
    const paymentsCollection = db.collection("payments");
    const announcementsCollection = db.collection("announcement");
    const commentsCollection = db.collection('comments');
    const reportsCollection = db.collection('reports');
    const tagsCollection = db.collection('tags');

    // custom middleware
    const verifyFBToken = async (req, res, next) => {
      const authHeader = req.headers.authorization;
      if (!authHeader) {
        return res.status(401).send({ message: "unauthorized access" });
      }
      const token = authHeader.split(" ")[1];
      if (!token) {
        return res.status(401).send({ message: "unauthorized access" });
      }

      // verify the token
      try {
        const decoded = await admin.auth().verifyIdToken(token);
        req.decoded = decoded;
        next();
      } catch (error) {
        return res.status(403).send({ message: "forbidden access" });
      }
    };

    const verifyAdmin = async (req, res, next) => {
      const requesterEmail = req.decoded?.email;
      const adminUser = await usersCollection.findOne({
        email: requesterEmail,
      });
      if (adminUser?.role !== "admin") {
        return res.status(403).send({ message: "forbidden access" });
      }
      next();
    };

    // all Users for managing users
    app.get("/allUsers", verifyFBToken, verifyAdmin, async (req, res) => {
  try {
    const search = req.query.search;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const filter =
      search && search.trim().length > 0
        ? { name: { $regex: new RegExp(search, 'i') } }
        : {};

    const users = await usersCollection.find(filter).skip(skip).limit(limit).toArray();
    const totalCount = await usersCollection.countDocuments(filter);

    res.send({ users, totalCount });
  } catch (error) {
    console.error("Error fetching users:", error);
    res.status(500).send({ message: "Failed to fetch users" });
  }
});




    
    app.get("/users", verifyFBToken, async (req, res) => {
      try {
        const email = req.query.email;

        if (!email) {
          return res.status(400).send({ message: "Email is required" });
        }

        const user = await usersCollection.findOne({ email });

        if (!user) {
          return res.status(404).send({ message: "User not found" });
        }

        res.send(user);
      } catch (error) {
        console.error("Error getting user by email:", error);
        res.status(500).send({ message: "Failed to fetch user" });
      }
    });

    app.post("/users", async (req, res) => {
      const email = req.body.email;
      const userExists = await usersCollection.findOne({ email });
      if (userExists) {
        
        return res
          .status(200)
          .send({ message: "User already exists", inserted: false });
      }
      const user = req.body;
      const result = await usersCollection.insertOne(user);
      res.send(result);
    });

    app.get("/users/:email/role", verifyFBToken, async (req, res) => {
      try {
        const email = req.params.email;

        if (!email) {
          return res.status(400).send({ message: "Email is required" });
        }

        const user = await usersCollection.findOne({ email });

        if (!user) {
          return res.status(404).send({ message: "User not found" });
        }

        res.send({ role: user.role || "user" });
      } catch (error) {
        console.error("Error getting user role:", error);
        res.status(500).send({ message: "Failed to get role" });
      }
    });

    app.patch("/user/role/:id", verifyFBToken,  async (req, res) => {
      try {
        const userId = req.params.id;
        const { role } = req.body;

        if (!role) {
          return res.status(400).send({ message: "Role is required" });
        }

        const filter = { _id: new ObjectId(userId) };
        const updateDoc = {
          $set: {
            role,
          },
        };

        const result = await usersCollection.updateOne(filter, updateDoc);

        if (result.modifiedCount > 0) {
          res.send({
            message: "Role updated successfully",
            modifiedCount: result.modifiedCount,
          });
        } else {
          res
            .status(404)
            .send({ message: "User not found or role not changed" });
        }
      } catch (error) {
        console.error("Error updating user role:", error);
        res.status(500).send({ message: "Failed to update role" });
      }
    });

    app.get("/posts", verifyFBToken, async (req, res) => {
  const email = req.query.email;
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;

  if (!email) {
    return res
      .status(400)
      .send({ message: "Email query parameter is required." });
  }

  try {
    const skip = (page - 1) * limit;

    const [totalCount, userPosts] = await Promise.all([
      postsCollection.countDocuments({ authorEmail: email }),
      postsCollection
        .find({ authorEmail: email })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
    ]);

    res.send({
      posts: userPosts,
      totalCount,
    });
  } catch (error) {
    console.error("Error fetching user posts:", error);
    res.status(500).send({ message: "Internal server error." });
  }
});


    app.post("/posts", verifyFBToken, async (req, res) => {
      try {
        const post = req.body;

        const result = await postsCollection.insertOne(post);

        res.status(201).json({
          message: "Post added successfully",
          insertedId: result.insertedId,
        });
      } catch (error) {
        console.error("Error adding post:", error);
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    // DELETE a post by ID
    app.delete("/posts/:id", verifyFBToken, async (req, res) => {
      const postId = req.params.id;

      try {
        const result = await postsCollection.deleteOne({
          _id: new ObjectId(postId),
        });

        if (result.deletedCount === 1) {
          res.send(result);
        } else {
          res.status(404).send({ success: false, message: "Post not found." });
        }
      } catch (error) {
        console.error("Error deleting post:", error);
        res.status(500).send({
          success: false,
          message: "Server error while deleting post.",
        });
      }
    });

    app.get("/posts/count", verifyFBToken, async (req, res) => {
      const email = req.query.email;
      if (!email)
        return res.status(400).send({ error: "Email query is required" });

      try {
        const postCount = await postsCollection.countDocuments({
          authorEmail: email,
        });
        const user = await usersCollection.findOne({ email });

        res.send({
          count: postCount,
          role: user?.role || "bronze_user",
        });
      } catch (error) {
        console.error(error);
        res.status(500).send({ error: "Server error" });
      }
    });

    app.get("/posts/recent", verifyFBToken, async (req, res) => {
      try {
        const userEmail = req.query.email;
        if (!userEmail) {
          return res.status(400).send({ message: "Email is required" });
        }

        const query = { authorEmail: userEmail };
        const options = {
          sort: { createdAt: -1 }, 
          limit: 3, 
        };

        const recentPosts = await postsCollection
          .find(query, options)
          .toArray();

        res.send(recentPosts);
      } catch (error) {
        console.error("Error fetching recent posts:", error);
        res.status(500).send({ message: "Failed to get recent posts" });
      }
    });

    // announcement
    app.get("/announcements", async (req, res) => {
      try {
        const announcements = await announcementsCollection
          .find()
          .sort({ created_at: -1 })
          .toArray();
        res.send(announcements);
      } catch (error) {
        res.status(500).send({ message: "Failed to fetch announcements" });
      }
    });

    app.post("/announcements", verifyFBToken, verifyAdmin, async (req, res) => {
      try {
        const { title, description, authorName, authorImage } = req.body;

        const doc = {
          title,
          description,
          authorName,
          authorImage,
          created_at: new Date(),
        };

        const result = await announcementsCollection.insertOne(doc);
        res.status(201).send({ insertedId: result.insertedId });
      } catch (error) {
        res.status(500).send({ message: "Failed to create announcement" });
      }
    });




    // reports
    // POST /reports
app.post('/reports', verifyFBToken, async (req, res) => {
  try {
    const { commentId, commenterEmail, commentText, feedback } = req.body;

    if (!commentId || !commenterEmail || !feedback) {
      return res.status(400).send({ message: 'Missing required fields' });
    }

    const report = {
      commentId,
      commenterEmail,
      commentText,
      feedback,
      createdAt: new Date().toISOString()
    };

    await reportsCollection.insertOne(report);
    res.send({ success: true, message: 'Report submitted' });
  } catch (err) {
    console.error(err);
    res.status(500).send({ message: 'Failed to submit report' });
  }
});

// GET admin profile
app.get('/admin/profile', verifyFBToken, verifyAdmin, async (req, res) => {
  const email = req.query.email;
  if (!email) {
    return res.status(400).send({ error: 'Email is required' });
  }

  const admin = await usersCollection.findOne({ email });
  if (!admin || admin.role !== 'admin') {
    return res.status(403).send({ error: 'Not authorized or admin not found' });
  }

  res.send({
    name: admin.name || 'Admin',
    email: admin.email,
    image: admin.image,
  });
});


// GET admin stats (posts, comments, users)
app.get('/admin/stats', verifyFBToken, verifyAdmin, async (req, res) => {
  const posts = await postsCollection.countDocuments();
  const comments = await commentsCollection.countDocuments();
  const users = await usersCollection.countDocuments();
  res.send({ posts, comments, users });
});

// POST add a new tag
app.post('/tags', verifyFBToken,verifyAdmin, async (req, res) => {
  const { tag } = req.body;
  if (!tag) return res.status(400).send({ message: 'Tag is required' });
  const result = await tagsCollection.insertOne({ tag });
  res.send(result);
});


app.get("/tags", verifyFBToken, async (req, res) => {
  const tags = await db.collection("tags").find().toArray();
  res.send(tags);
});


// GET /reports
app.get('/reports', verifyFBToken, verifyAdmin, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;

  try {
    const skip = (page - 1) * limit;

    const [totalCount, reports] = await Promise.all([
      reportsCollection.countDocuments(),
      reportsCollection
        .find()
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
    ]);

    res.send({
      reports,
      totalCount,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ message: 'Failed to fetch reports' });
  }
});


// DELETE /reports/:id
app.delete('/reports/:id', verifyFBToken, verifyAdmin, async (req, res) => {
  try {
    const id = req.params.id;
    const result = await reportsCollection.deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount === 0) {
      return res.status(404).send({ message: 'Report not found' });
    }

    res.send({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).send({ message: 'Failed to dismiss report' });
  }
});



    // all posts for hoe section
    
    // 1. Get posts with pagination and sorting
// GET /posts?page=1&sort=latest|popularity
app.get('/allPosts', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 5;
    const sort = req.query.sort === 'popularity' ? 'popularity' : 'latest';
    const search = req.query.search || "";

    const skip = (page - 1) * limit;

    const matchStage = search
      ? [{ $match: { tag: { $regex: search, $options: "i" } } }]
      : [];

    let pipeline = [];

    if (sort === 'popularity') {
      pipeline = [
        ...matchStage,
        {
          $addFields: {
            voteDifference: { $subtract: ['$upVote', '$downVote'] },
          },
        },
        { $sort: { voteDifference: -1, createdAt: -1 } },
        { $skip: skip },
        { $limit: limit },
      ];
    } else {
      pipeline = [
        ...matchStage,
        { $sort: { createdAt: -1 } },
        { $skip: skip },
        { $limit: limit },
      ];
    }

    const posts = await postsCollection.aggregate(pipeline).toArray();

    
    const total = await postsCollection.countDocuments(
      search ? { tag: { $regex: search, $options: "i" } } : {}
    );

    const postIds = posts.map((p) => p._id.toString());
    const commentsCount = await commentsCollection.aggregate([
      { $match: { postId: { $in: postIds } } },
      { $group: { _id: '$postId', count: { $sum: 1 } } },
    ]).toArray();

    const commentCountMap = {};
    commentsCount.forEach((item) => {
      commentCountMap[item._id] = item.count;
    });

    const postsWithComments = posts.map((post) => ({
      ...post,
      commentCount: commentCountMap[post._id.toString()] || 0,
    }));

    res.send({ posts: postsWithComments, total });
  } catch (err) {
    console.error(err);
    res.status(500).send({ message: 'Failed to get posts' });
  }
});


// 2. Get single post by id
// GET /posts/:id
app.get('/posts/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const post = await postsCollection.findOne({ _id: new ObjectId(id) });
    if (!post) return res.status(404).send({ message: 'Post not found' });
    res.send(post);
  } catch (err) {
    console.error(err);
    res.status(500).send({ message: 'Failed to get post' });
  }
});

// 3. Patch post vote (upvote or downvote)
// PATCH /posts/vote/:id  with body { voteType: 'upvote' | 'downvote' }
const { ObjectId } = require("mongodb");

app.patch('/posts/vote/:id', async (req, res) => {
  try {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({ message: 'Invalid post ID format' });
    }

    const { voteType } = req.body;


    if (!['upvote', 'downvote'].includes(voteType)) {
      return res.status(400).send({ message: 'Invalid voteType' });
    }

    const updateField = voteType === 'upvote' ? 'upVote' : 'downVote';

    const updateResult = await postsCollection.findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $inc: { [updateField]: 1 } },
      {
        returnDocument: 'after', 
      }
    );



    res.send(updateResult);
  } catch (err) {
    console.error("Vote update error:", err);
    res.status(500).send({ message: 'Failed to update vote' });
  }
});


// 4. Get comments for a post
// GET /comments?postId=xxx
app.get('/comments', async (req, res) => {
  try {
    const postId = req.query.postId;
    if (!postId) return res.status(400).send({ message: 'postId required' });

    const comments = await commentsCollection.find({ postId }).sort({ createdAt: -1 }).toArray();
    res.send(comments);
  } catch (err) {
    console.error(err);
    res.status(500).send({ message: 'Failed to get comments' });
  }
});

// 5. Add comment
// POST /comments
app.post('/comments', async (req, res) => {
  try {
    const { postId, authorEmail, authorName, commentText, createdAt } = req.body;
    if (!postId || !authorEmail || !commentText) {
      return res.status(400).send({ message: 'Required fields missing' });
    }

    const newComment = {
      postId,
      authorEmail,
      authorName,
      commentText,
      createdAt: createdAt || new Date().toISOString(),
    };

    await commentsCollection.insertOne(newComment);
    res.send({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).send({ message: 'Failed to add comment' });
  }
});

// DELETE /comments/:id
app.delete('/comments/:id', verifyFBToken, verifyAdmin, async (req, res) => {
  try {
    const id = req.params.id;
    const result = await commentsCollection.deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount === 0) {
      return res.status(404).send({ message: 'Comment not found' });
    }

    res.send({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).send({ message: 'Failed to delete comment' });
  }
});


    // payment

    app.post("/create-membership-intent", async (req, res) => {
      try {
        const amountInCents = 4999; // $20 membership fee
        const paymentIntent = await stripe.paymentIntents.create({
          amount: amountInCents,
          currency: "usd",
          payment_method_types: ["card"],
        });

        res.send({ clientSecret: paymentIntent.client_secret });
      } catch (error) {
        console.error("Error creating payment intent:", error);
        res.status(500).send({ message: "Failed to create payment intent" });
      }
    });

    app.post("/membership-payment", verifyFBToken, async (req, res) => {
      try {
        const { email, transactionId, paymentMethod } = req.body;

        // Step 1: Update user role to gold_user
        const userUpdateRes = await usersCollection.updateOne(
          { email: email },
          {
            $set: {
              role: "gold_user",
              upgraded_at: new Date(),
            },
          }
        );

        // Step 2: Save payment record
        const paymentDoc = {
          email,
          transactionId,
          paymentMethod,
          type: "membership",
          amount: 20,
          paid_at: new Date(),
          paid_at_string: new Date().toISOString(),
        };

        const insertResult = await paymentsCollection.insertOne(paymentDoc);

        res.send({
          message: "Membership upgraded to gold_user",
          insertedId: insertResult.insertedId,
          modifiedCount: userUpdateRes.modifiedCount,
        });
      } catch (error) {
        console.error("Membership upgrade failed:", error);
        res.status(500).send({ message: "Failed to upgrade membership" });
      }
    });

    // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!"
    );
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

// sample route
app.get("/", (req, res) => {
  res.send("Server is running ");
});

// start the server
app.listen(port, () => {
  console.log(`Server is running on port ${port}`);
});
